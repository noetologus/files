"""Порты возможностей вне P0 (§1.4): интерфейс есть, реализации нет.

Каждая возможность обязана иметь порт-интерфейс и ADR «почему отложено».
Попытка вызвать отложенную возможность завершается UOEE-E9010, а не молчаливым
успехом: продукт честно сообщает границу объёма.
"""
from __future__ import annotations

from typing import Any, Protocol, runtime_checkable

from backend.core.errors import UoeeError


class DeferredCapability:
    """База отложенной возможности: держит секцию ТЗ и причину отказа."""

    capability_id: str = ""
    section: str = ""
    title_ru: str = ""
    reason_ru: str = ""
    adr: str = "ADR-0008-deferred-p0-capabilities.md"

    def refuse(self, action: str = "") -> None:
        """Отказывает в вызове отложенной возможности кодом UOEE-E9010."""
        raise UoeeError("UOEE-E9010", details={
            "capability": self.capability_id,
            "reason": self.reason_ru,
            "section": self.section,
            "adr": self.adr,
            "action": action or self.capability_id,
        })

    def describe(self) -> dict[str, Any]:
        """Паспорт отложенной возможности для API и документации."""
        return {
            "capability_id": self.capability_id,
            "section": self.section,
            "title_ru": self.title_ru,
            "reason_ru": self.reason_ru,
            "adr": self.adr,
            "implemented": False,
        }


class OrchestratorCapability(DeferredCapability):
    capability_id = "orchestrator"
    section = "§1.4"
    title_ru = "Мультиагентный оркестратор"
    reason_ru = "Оркестратор распыляет P0: продукт ведёт один детерминированный конвейер операций."


class LogicLanguageCapability(DeferredCapability):
    capability_id = "logic_language_generation"
    section = "§1.4"
    title_ru = "Автоматическое создание новых логических языков"
    reason_ru = "Генерация языков не проверяема существующими профилями и линтерами."


class MathProofCapability(DeferredCapability):
    capability_id = "math_proof"
    section = "§1.4"
    title_ru = "Доказательство математических гипотез"
    reason_ru = "Доказательство гипотез — отдельная предметная область, вне конвейера онтологий."


class TwinSimulationCapability(DeferredCapability):
    capability_id = "twin_simulation"
    section = "§1.4"
    title_ru = "Физическая симуляция двойников"
    reason_ru = "Симуляция требует численных моделей предметной области; валидация L8 работает на данных."


class MarketplaceCapability(DeferredCapability):
    capability_id = "marketplace"
    section = "§1.4"
    title_ru = "Маркетплейс моделей"
    reason_ru = "Маркетплейс требует мультиарендности и доверия к внешним пакетам."


class FederationCapability(DeferredCapability):
    capability_id = "federation"
    section = "§1.4"
    title_ru = "Многоорганизационная федерация"
    reason_ru = "Федерация требует согласованного обмена идентичностями между организациями."


class AutonomousEvolutionCapability(DeferredCapability):
    capability_id = "autonomous_evolution"
    section = "§1.4"
    title_ru = "Автономная эволюция модели"
    reason_ru = "Автономные изменения противоречат правилу «человек утверждает каждую мутацию»."


class MedicalTerminologyCapability(DeferredCapability):
    capability_id = "medical_terminology"
    section = "§1.4"
    title_ru = "Медицинские терминологии SNOMED/FHIR"
    reason_ru = "Лицензии и клинические требования выходят за рамки P0."


class AdvancedAnalyzersCapability(DeferredCapability):
    capability_id = "advanced_analyzers"
    section = "§1.4"
    title_ru = "25 «Advanced» анализаторов"
    reason_ru = "Анализаторы не имеют приёмки в P0; базовые 4 механизма валидации закрывают объём."


class WorkflowBuilderCapability(DeferredCapability):
    capability_id = "workflow_builder"
    section = "§1.4"
    title_ru = "Workflow-конструктор с GUI"
    reason_ru = "Сценарии покрыты операциями и тренером; графический конструктор дублирует реестр."


@runtime_checkable
class OrchestratorPort(Protocol):
    """Порт оркестратора: контракт зафиксирован, реализация отложена."""

    def plan(self, goal: dict[str, Any]) -> dict[str, Any]: ...

    def dispatch(self, plan_id: str, agent: str) -> dict[str, Any]: ...


@runtime_checkable
class FederationPort(Protocol):
    """Порт федерации: обмен пакетами между организациями."""

    def publish(self, package_id: str, endpoint: str) -> dict[str, Any]: ...

    def subscribe(self, endpoint: str) -> dict[str, Any]: ...


@runtime_checkable
class TwinPort(Protocol):
    """Порт цифрового двойника: запуск физической симуляции."""

    def simulate(self, revision_id: str, horizon: float) -> dict[str, Any]: ...


@runtime_checkable
class MarketplacePort(Protocol):
    """Порт маркетплейса: публикация и получение моделей."""

    def list_offers(self, query: str) -> list[dict[str, Any]]: ...

    def install(self, offer_id: str) -> dict[str, Any]: ...


CAPABILITIES: tuple[DeferredCapability, ...] = (
    OrchestratorCapability(),
    LogicLanguageCapability(),
    MathProofCapability(),
    TwinSimulationCapability(),
    MarketplaceCapability(),
    FederationCapability(),
    AutonomousEvolutionCapability(),
    MedicalTerminologyCapability(),
    AdvancedAnalyzersCapability(),
    WorkflowBuilderCapability(),
)

PORTS: dict[str, str] = {
    "orchestrator": "OrchestratorPort",
    "federation": "FederationPort",
    "twin_simulation": "TwinPort",
    "marketplace": "MarketplacePort",
}


def catalog() -> dict[str, Any]:
    """Реестр отложенных возможностей с портами и ADR."""
    return {
        "capabilities": [capability.describe() | {"port": PORTS.get(capability.capability_id, "")}
                         for capability in CAPABILITIES],
        "count": len(CAPABILITIES),
        "policy_ru": "Вне P0 §1.4: порт-интерфейс и ADR обязательны, реализация запрещена.",
    }


def by_id(capability_id: str) -> DeferredCapability:
    """Ищет отложенную возможность по идентификатору."""
    for capability in CAPABILITIES:
        if capability.capability_id == capability_id:
            return capability
    raise UoeeError("UOEE-E2002", details={"detail": f"нет отложенной возможности {capability_id}"})

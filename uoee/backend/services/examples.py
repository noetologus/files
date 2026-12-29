"""Исполняемые примеры справки §26.5: прогон в изолированной песочнице.

Пример из `contracts/help-examples.json` — это последовательность шагов
(import/profile/validate/extract/matching/compose/diff/export) и ожиданий к
результату. Песочница поднимает отдельную SQLite-базу и отдельные хранилища во
временном каталоге, поэтому прогон не видит рабочее пространство инженера и не
меняет его. Расхождение ожидания с фактом — провал примера, а значит и гейта
`tools/help_examples_check.py`: справка не может устареть молча.
"""
from __future__ import annotations

import shutil
import tempfile
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator

from sqlalchemy.orm import Session, sessionmaker

from backend.adapters.base import AdapterContext
from backend.adapters.registry import AdapterRegistry
from backend.archive.store import ObjectStore
from backend.core.errors import UoeeError
from backend.db.models import Base
from backend.db.session import make_engine
from backend.native.store import NativeStore
from backend.services.composition import CompositionService
from backend.services.diff import DiffService
from backend.services.extraction import ExtractionRequest, ExtractionService
from backend.services.import_ import ImportOptions, ImportService
from backend.services.matching import MatchingService
from backend.services.profile import ProfileService
from backend.services.revisions import RevisionStore
from backend.services.validation import ValidationService

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = ROOT / "contracts" / "help-examples.json"
OPS = ("eq", "eq_path", "gte", "lte", "len_gte", "nonempty", "contains", "in")


@dataclass
class StepResult:
    """Результат одного шага примера."""

    action: str
    ok: bool
    detail: str = ""


@dataclass
class ExampleResult:
    """Результат прогона примера: шаги, проверки, вердикт."""

    id: str
    title_ru: str
    passed: bool
    steps: list[StepResult] = field(default_factory=list)
    checks: list[dict[str, Any]] = field(default_factory=list)
    values: dict[str, Any] = field(default_factory=dict)
    error: str | None = None
    duration_ms: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        """Сериализация результата."""
        return {"id": self.id, "title_ru": self.title_ru, "passed": self.passed,
                "steps": [{"action": step.action, "ok": step.ok, "detail": step.detail}
                          for step in self.steps],
                "checks": self.checks, "values": self.values, "error": self.error,
                "duration_ms": round(self.duration_ms, 2)}


def load_contract(path: Path | None = None) -> dict[str, Any]:
    """Читает контракт примеров."""
    import json

    return json.loads(Path(path or CONTRACT).read_text(encoding="utf-8"))


def resolve(values: dict[str, Any], path: str) -> Any:
    """Достаёт значение по точечному пути."""
    current: Any = values
    for part in path.split("."):
        if isinstance(current, dict):
            current = current.get(part)
        elif isinstance(current, list) and part.isdigit():
            index = int(part)
            current = current[index] if index < len(current) else None
        else:
            return None
    return current


def evaluate(check: dict[str, Any], values: dict[str, Any]) -> dict[str, Any]:
    """Проверяет одно ожидание и возвращает отчёт."""
    actual = resolve(values, check["path"])
    expected = check.get("value")
    op = check["op"]
    if op == "eq_path":
        expected = resolve(values, str(expected))
    ok = _compare(op, actual, expected)
    return {"path": check["path"], "op": op, "expected": expected,
            "actual": actual, "ok": ok}


def _compare(op: str, actual: Any, expected: Any) -> bool:
    """Сравнение с учётом оператора."""
    if op == "eq":
        return actual == expected
    if op == "eq_path":
        return actual == expected
    if op == "gte":
        return isinstance(actual, (int, float)) and actual >= expected
    if op == "lte":
        return isinstance(actual, (int, float)) and actual <= expected
    if op == "len_gte":
        return hasattr(actual, "__len__") and len(actual) >= expected
    if op == "nonempty":
        return bool(actual)
    if op == "contains":
        return actual is not None and expected in actual
    if op == "in":
        return actual in (expected or [])
    return False


@contextmanager
def sandbox() -> Iterator[dict[str, Any]]:
    """Изолированная среда: своя БД, свои хранилища, свой каталог."""
    directory = Path(tempfile.mkdtemp(prefix="uoee-help-"))
    engine = make_engine(f"sqlite:///{directory / 'sandbox.db'}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False, future=True)
    session: Session = factory()
    try:
        revisions = RevisionStore(session)
        ctx = AdapterContext(archive=ObjectStore(root=directory / "archive"),
                             native=NativeStore(root=directory / "native"),
                             ir_loader=revisions.load)
        # Свой реестр адаптеров: песочница не перевешивает глобальный загрузчик IR.
        yield {"session": session, "revisions": revisions, "ctx": ctx,
               "registry": AdapterRegistry(ctx), "dir": directory}
    finally:
        session.close()
        engine.dispose()
        shutil.rmtree(directory, ignore_errors=True)


def _import(environment: dict[str, Any], fixture: dict[str, Any]) -> dict[str, Any]:
    """Импорт фикстуры в песочницу."""
    service = ImportService(environment["session"], ctx=environment["ctx"])
    result = service.import_bytes(fixture["body"].encode("utf-8"), fixture["filename"],
                                  options=ImportOptions())
    return {"revision_id": result.revision_id, "model_id": result.model_id,
            "counters": result.counters, "reused": result.reused,
            "report": {"status": "ok", "diagnostics": result.diagnostics,
                       "loss_report": result.loss_report}}


def _run_step(environment: dict[str, Any], step: dict[str, Any], state: dict[str, Any],
              fixtures: dict[str, Any], contract: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Выполняет шаг и возвращает ключ и результат."""
    action = step["action"]
    revisions: RevisionStore = environment["revisions"]
    if action == "import":
        fixture = fixtures[step["fixture"]]
        result = _import(environment, fixture)
        key = "import" if "import" not in state else "import.second"
        if key == "import.second":
            state.setdefault("import", state["import"])
        return key, result
    if action == "profile":
        return "profile", ProfileService(revisions).build(state["import"]["revision_id"]).to_dict()
    if action == "validate":
        report = ValidationService(revisions, environment["registry"]).run(
            state["import"]["revision_id"], level=step.get("level", "L3"))
        return "validation", report.to_dict()
    if action == "extract":
        request = ExtractionRequest(seeds=[{"predicate": step["seed"], "params": step.get("params", {})}],
                                    closure_ops=list(step.get("closure", [])),
                                    guarantee=step.get("guarantee", "G1"))
        preview = ExtractionService(revisions, environment["session"]).preview(
            state["import"]["revision_id"], request)
        payload = preview.to_dict()
        payload["module_size"] = int((payload.get("counters") or {}).get("module_size", 0))
        payload["guarantee"] = payload.get("guarantee_level")
        return "extraction", payload
    if action == "matching":
        documents = _documents(state, revisions)
        return "matching", MatchingService().run(documents[0], documents[1],
                                                 threshold=step.get("threshold", 0.8))
    if action == "compose":
        documents = _documents(state, revisions)
        return "composition", _compose(documents, step.get("mode", "union"))
    if action == "diff":
        documents = _documents(state, revisions)
        return "diff", DiffService().compute(documents[0], documents[1])
    if action == "export":
        return "export", _export(environment, state["import"]["revision_id"], step.get("format", "turtle"))
    raise UoeeError("UOEE-E2002", f"неизвестный шаг примера {action}")


def _compose(documents: list[Any], mode: str) -> dict[str, Any]:
    """Композиция без сериализации документа."""
    result = CompositionService().compose(documents, mode=mode)
    return {"mode": result["mode"], "objects": len(result["objects"]), "edges": len(result["edges"]),
            "conflicts": result["conflicts"], "stats": result["stats"]}


def _export(environment: dict[str, Any], revision_id: str, format_id: str) -> dict[str, Any]:
    """Экспорт ревизии через адаптер."""
    from backend.services.export_ import ExportService

    result = ExportService(environment["revisions"], environment["registry"]).export(revision_id, format_id)
    return {key: result[key] for key in ("format_id", "adapter_id", "filename", "media_type",
                                         "sha256", "bytes", "roundtrip_isomorphic", "roundtrip_checked")}


def _documents(state: dict[str, Any], revisions: RevisionStore) -> list[Any]:
    """Документы, импортированные в песочницу, в порядке шагов."""
    first = revisions.load(state["import"]["revision_id"])
    second_row = state.get("import", {}).get("second") or state.get("import.second")
    if not second_row:
        return [first]
    return [first, revisions.load(second_row["revision_id"])]


def run_example(example: dict[str, Any], contract: dict[str, Any]) -> ExampleResult:
    """Прогоняет один пример в песочнице."""
    started = time.perf_counter()
    result = ExampleResult(id=example["id"], title_ru=example.get("title_ru", ""), passed=False)
    state: dict[str, Any] = {}
    with sandbox() as environment:
        try:
            for step in example["steps"]:
                key, payload = _run_step(environment, step, state, contract["fixtures"], contract)
                if key == "import.second":
                    state.setdefault("import", {})["second"] = payload
                    result.values["import.second"] = payload
                elif key == "import" and "import" in state:
                    state["import"]["second"] = payload
                    result.values["import.second"] = payload
                else:
                    state[key] = payload
                    result.values[key] = payload
                result.steps.append(StepResult(action=step["action"], ok=True))
            for check in example.get("expect", []):
                outcome = evaluate(check, result.values)
                result.checks.append(outcome)
            result.passed = all(item["ok"] for item in result.checks) and bool(result.checks)
        except UoeeError as error:
            result.error = f"{error.code}: {error.message}"
            result.steps.append(StepResult(action="error", ok=False, detail=result.error))
        except Exception as error:  # noqa: BLE001 - пример не должен ломать гейт исключением
            result.error = f"{type(error).__name__}: {error}"
            result.steps.append(StepResult(action="error", ok=False, detail=result.error))
    result.duration_ms = (time.perf_counter() - started) * 1000
    return result


def run_all(contract: dict[str, Any] | None = None) -> list[ExampleResult]:
    """Прогоняет все примеры контракта."""
    contract = contract or load_contract()
    return [run_example(example, contract) for example in contract["examples"]]


def run_by_id(example_id: str, contract: dict[str, Any] | None = None) -> ExampleResult:
    """Прогоняет один пример по идентификатору."""
    contract = contract or load_contract()
    for example in contract["examples"]:
        if example["id"] == example_id:
            return run_example(example, contract)
    raise UoeeError("UOEE-E2002", f"пример {example_id} не найден")

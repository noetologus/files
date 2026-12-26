"""Реестр ошибок UOEE: коды, HTTP-статусы, русские шаблоны сообщений."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from backend.core.config import SETTINGS


@dataclass(frozen=True)
class ErrorSpec:
    """Описание одного кода ошибки из contracts/errors.yaml."""

    code: str
    http: int
    slug: str
    message_ru: str
    details: dict[str, str] = field(default_factory=dict)
    help: str = ""
    related: str = ""


@lru_cache(maxsize=1)
def error_registry() -> dict[str, ErrorSpec]:
    """Загружает реестр ошибок (YAML или JSON) и кэширует его."""
    path = SETTINGS.contracts_dir / "errors.yaml"
    raw = path.read_text(encoding="utf-8")
    try:
        import yaml

        data = yaml.safe_load(raw)
    except ImportError:  # pragma: no cover - fallback без pyyaml
        data = json.loads(raw)
    return {
        item["code"]: ErrorSpec(
            code=item["code"],
            http=int(item["http"]),
            slug=item["slug"],
            message_ru=item["message_ru"],
            details=item.get("details") or {},
            help=item.get("help", ""),
            related=item.get("related", ""),
        )
        for item in data["codes"]
    }


class UoeeError(Exception):
    """Доменная ошибка с кодом реестра и русским сообщением."""

    def __init__(self, code: str, message: str | None = None, *, details: dict[str, Any] | None = None,
                 element_refs: list[str] | None = None) -> None:
        spec = error_registry().get(code)
        if spec is None:
            raise KeyError(f"код ошибки отсутствует в реестре: {code}")
        self.code = code
        self.spec = spec
        self.http_status = spec.http
        self.details = dict(details or {})
        self.element_refs = list(element_refs or [])
        if message is None:
            message = _format(spec.message_ru, self.details)
        self.message = message
        super().__init__(message)

    def to_dict(self, trace: str = "-") -> dict[str, Any]:
        """Сериализует ошибку в формат API §13.6."""
        return {
            "code": self.code,
            "message": self.message,
            "details": [{"key": k, "value": v} for k, v in sorted(self.details.items())],
            "trace_id": trace,
            "element_refs": self.element_refs,
            "help": self.spec.help,
        }


def _format(template: str, values: dict[str, Any]) -> str:
    try:
        return template.format(**values)
    except (KeyError, IndexError, ValueError):
        return template


def err(code: str, **details: Any) -> UoeeError:
    """Создаёт ошибку по коду с подстановкой деталей."""
    return UoeeError(code, details=details)


def code_list() -> list[str]:
    """Возвращает все коды реестра (для гейтов и справки)."""
    return sorted(error_registry())

"""Конфигурация UOEE. Читается из переменных окружения, значения по умолчанию безопасны."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from backend.core.thresholds import LIMITS

ROOT = Path(os.environ.get("UOEE_ROOT", Path(__file__).resolve().parents[2])).resolve()

DEFAULT_WORKSPACE = "ws-default"
DEMO_WORKSPACE = "ws-demo"


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    root: Path = ROOT
    data_dir: Path = field(default_factory=lambda: Path(os.environ.get("UOEE_DATA_DIR", ROOT / ".data")))
    database_url: str = field(
        default_factory=lambda: os.environ.get(
            "UOEE_DATABASE_URL", f"sqlite:///{Path(os.environ.get('UOEE_DATA_DIR', ROOT / '.data')) / 'uoee.db'}"
        )
    )
    locale: str = field(default_factory=lambda: os.environ.get("UOEE_LOCALE", "ru"))
    max_file_bytes: int = field(default_factory=lambda: _env_int("UOEE_MAX_FILE_BYTES", LIMITS.max_file_bytes))
    max_zip_unpacked: int = field(default_factory=lambda: _env_int("UOEE_MAX_ZIP_UNPACKED", LIMITS.max_zip_unpacked))
    max_zip_ratio: int = field(default_factory=lambda: _env_int("UOEE_MAX_ZIP_RATIO", LIMITS.max_zip_ratio))
    max_zip_files: int = field(default_factory=lambda: _env_int("UOEE_MAX_ZIP_FILES", LIMITS.max_zip_files))
    parser_timeout_s: int = field(default_factory=lambda: _env_int("UOEE_PARSER_TIMEOUT", LIMITS.parser_timeout_s))
    worker_mem_mb: int = field(default_factory=lambda: _env_int("UOEE_WORKER_MEM_MB", LIMITS.worker_mem_mb))
    context_nodes: int = field(default_factory=lambda: _env_int("UOEE_AI_CONTEXT_NODES", 200))
    ai_budget_usd: float = field(default_factory=lambda: float(os.environ.get("UOEE_AI_BUDGET_USD", "1.0")))
    allow_network: bool = field(default_factory=lambda: os.environ.get("UOEE_ALLOW_NETWORK") == "1")
    remote_allowlist: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            x.strip() for x in os.environ.get("UOEE_REMOTE_ALLOWLIST", "").split(",") if x.strip()
        )
    )

    @property
    def contracts_dir(self) -> Path:
        return self.root / "contracts"

    @property
    def archive_dir(self) -> Path:
        return self.data_dir / "archive"

    @property
    def frontend_dir(self) -> Path:
        return self.root / "frontend"


SETTINGS = Settings()


def reload_settings() -> Settings:
    """Перечитывает настройки (используется в тестах с временным каталогом)."""
    global SETTINGS
    SETTINGS = Settings()
    return SETTINGS


def product_version() -> str:
    """Версия продукта из `version.json` (единый источник для API и поставки)."""
    path = Path(__file__).resolve().parents[2] / "version.json"
    return json.loads(path.read_text(encoding="utf-8"))["version"]

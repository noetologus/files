"""Runtime configuration for the optional Mathesis deep-analysis backend."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA = ROOT / "server" / "data"


def _split(value: str) -> tuple[str, ...]:
    return tuple(part.strip() for part in value.split(",") if part.strip())


@dataclass(frozen=True)
class Settings:
    api_version: str = "24.0"
    root: Path = ROOT
    data_dir: Path = field(default_factory=lambda: Path(os.getenv("MATHESIS_DATA", str(DEFAULT_DATA))))
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", ""))
    library_dir: Path = field(default_factory=lambda: Path(os.getenv("MATHESIS_LIBRARY", "/srv/mathesis/library")))
    node_bin: str = field(default_factory=lambda: os.getenv("MATHESIS_NODE", "node"))
    node_timeout: float = field(default_factory=lambda: float(os.getenv("MATHESIS_NODE_TIMEOUT", "45")))
    max_text: int = field(default_factory=lambda: int(os.getenv("MATHESIS_MAX_TEXT", "120000")))
    max_tokens: int = field(default_factory=lambda: int(os.getenv("MATHESIS_MAX_TOKENS", "2500")))
    cors_origins: tuple[str, ...] = field(default_factory=lambda: _split(os.getenv("MATHESIS_CORS_ORIGINS", "*")))
    save_runs: bool = field(default_factory=lambda: os.getenv("MATHESIS_SAVE_RUNS", "1") not in {"0", "false", "no"})

    def __post_init__(self) -> None:
        if not self.database_url:
            object.__setattr__(self, "database_url", f"sqlite:///{self.data_dir / 'mathesis.db'}")

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings

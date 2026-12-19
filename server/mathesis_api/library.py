"""Inspection of the shared mathesis-library directory and installed parser models."""
from __future__ import annotations

import importlib.metadata
import importlib.util
import shutil
import sys
from pathlib import Path

from .config import get_settings
from .language import MODEL_NAME

PACKAGES = (
    "fastapi", "uvicorn", "sqlalchemy", "pydantic", "spacy", "pymorphy3",
    "sympy", "pint", "z3-solver", "psycopg",
)


def _version(name: str) -> str | None:
    try:
        return importlib.metadata.version(name)
    except importlib.metadata.PackageNotFoundError:
        return None


def _model_present(lang: str) -> bool:
    module = MODEL_NAME.get(lang, "").replace("-", "_")
    return bool(module and importlib.util.find_spec(module))


def _dir_size(path: Path, limit: int = 20000) -> int:
    total = 0
    seen = 0
    if not path.exists():
        return 0
    for item in path.rglob("*"):
        if item.is_file():
            try:
                total += item.stat().st_size
            except OSError:
                pass
            seen += 1
            if seen >= limit:
                break
    return total


def status() -> dict:
    settings = get_settings()
    library = settings.library_dir
    venv = library / "venvs" / "shared"
    models = library / "models"
    return {
        "library": {
            "path": str(library),
            "exists": library.is_dir(),
            "venv": str(venv) if venv.exists() else "",
            "models": str(models) if models.exists() else "",
            "size_mb": round(_dir_size(library) / (1024 * 1024), 1),
        },
        "python": {"executable": sys.executable, "version": sys.version.split()[0]},
        "packages": {name: _version(name) for name in PACKAGES},
        "models": {lang: {"name": MODEL_NAME[lang], "present": _model_present(lang)}
                   for lang in MODEL_NAME},
        "node": {"bin": settings.node_bin, "present": bool(shutil.which(settings.node_bin))},
        "database": {"url": settings.database_url.split("@")[-1]},
    }

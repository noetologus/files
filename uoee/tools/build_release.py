"""Сборка архива поставки UOEE и проверка его свежести.

Архив содержит ровно то, что нужно для деплоя и прогона тестов: `backend/`,
`frontend/`, `contracts/`, `docs/`, `tools/`, `tests/`, `ci/`, `Makefile`,
`requirements.txt`. Виртуальные окружения, базы, кэши и гейтовые отчёты
исключены, поэтому архив воспроизводим: одинаковое дерево даёт одинаковый
`manifest.json` и одинаковый SHA-256 файла.

    python3 tools/build_release.py                 # собрать release/uoee-1.0.0.zip
    python3 tools/build_release.py --check         # проверить, что архив свежий
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RELEASE_DIR = ROOT / "release"
INCLUDE = ("backend", "frontend", "contracts", "docs", "tools", "tests", "ci", "ontology-pack")
INCLUDE_FILES = ("Makefile", "requirements.txt", "README.md", "version.json", "pyproject.toml",
                 "Dockerfile", "docker-compose.yml", ".gitignore")
# Без этих файлов архив не разворачивается: контейнер, зависимости, каталог онтологий.
REQUIRED = ("Dockerfile", "docker-compose.yml", "Makefile", "requirements.txt", "version.json",
            "README.md", "pyproject.toml", "backend/api/app.py", "frontend/index.html",
            "frontend/static/app.js", "ontology-pack/catalog.json", "ontology-pack/data/prov-o.ttl",
            "contracts/ui-registry.json", "ci/gates.sh")
SKIP_PARTS = {"__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", "node_modules",
              "cache",
              ".venv", "venv", "venv-shared", "release", ".agent", ".git"}
SKIP_SUFFIXES = (".pyc", ".pyo", ".db", ".db-wal", ".db-shm", ".log")
# Архивы в поставку не идут, но негативные фиксы (zip-бомба, zip-slip) — часть тестов.
ARCHIVE_SUFFIXES = (".zip", ".tar.gz")
ZIP_EPOCH = (2026, 1, 1, 0, 0, 0)


def product_version() -> str:
    """Версия продукта из `version.json`."""
    return json.loads((ROOT / "version.json").read_text(encoding="utf-8"))["version"]


def release_name() -> str:
    """Имя файла архива без расширения."""
    return f"uoee-{product_version()}"


def _skip(relative: Path) -> bool:
    if any(part in SKIP_PARTS for part in relative.parts):
        return True
    # Артефакты прогона гейтов: G12 сверяет архив с деревом во время самого прогона,
    # и свежая запись `ci/logs/<run>/…` иначе делает архив «устаревшим».
    if relative.parts[:2] == ("ci", "logs"):
        return True
    if relative.name.endswith(ARCHIVE_SUFFIXES):
        return not (relative.parts[:2] == ("tests", "fixtures"))
    if relative.name.startswith("run-") and relative.suffix == ".json":
        return True
    return relative.name.endswith(SKIP_SUFFIXES)


def collect_files() -> list[Path]:
    """Файлы поставки: относительные пути от корня `uoee/`, отсортированные."""
    files: list[Path] = []
    for name in INCLUDE:
        base = ROOT / name
        if not base.is_dir():
            continue
        for path in base.rglob("*"):
            if path.is_file():
                relative = path.relative_to(ROOT)
                if not _skip(relative):
                    files.append(relative)
    for name in INCLUDE_FILES:
        path = ROOT / name
        if path.is_file():
            files.append(path.relative_to(ROOT))
    present = {item.as_posix() for item in files}
    missing = [name for name in REQUIRED if name not in present]
    if missing:
        raise SystemExit("архив неполный, нет файлов деплоя: " + ", ".join(missing))
    return sorted(files, key=lambda item: item.as_posix())


def file_digest(path: Path) -> str:
    """SHA-256 файла."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_manifest(files: list[Path]) -> dict:
    """Манифест поставки: версия, файлы с размерами и хешами."""
    entries = [{"path": item.as_posix(), "size": (ROOT / item).stat().st_size,
                "sha256": file_digest(ROOT / item)} for item in files]
    return {"product": "UOEE", "version": product_version(), "file_count": len(entries),
            "total_bytes": sum(entry["size"] for entry in entries), "files": entries}


def write_archive(target: Path, files: list[Path], manifest: dict) -> None:
    """Пишет zip с фиксированными метками времени (детерминированный байт-в-байт)."""
    target.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        payload = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
        info = zipfile.ZipInfo("manifest.json", date_time=ZIP_EPOCH)
        info.external_attr = 0o644 << 16
        archive.writestr(info, payload)
        for relative in files:
            info = zipfile.ZipInfo(relative.as_posix(), date_time=ZIP_EPOCH)
            info.external_attr = 0o644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, (ROOT / relative).read_bytes())


def archive_path() -> Path:
    """Путь архива поставки."""
    return RELEASE_DIR / f"{release_name()}.zip"


def check() -> int:
    """Сверяет архив с деревом: набор файлов, размеры и хеши."""
    target = archive_path()
    if not target.is_file():
        print(f"ОШИБКА: архива нет: {target.relative_to(ROOT)} (соберите tools/build_release.py)")
        return 1
    files = collect_files()
    expected = build_manifest(files)
    with zipfile.ZipFile(target) as archive:
        names = set(archive.namelist())
        if "manifest.json" not in names:
            print("ОШИБКА: в архиве нет manifest.json")
            return 1
        actual = json.loads(archive.read("manifest.json"))
    problems: list[str] = []
    if actual.get("version") != expected["version"]:
        problems.append(f"версия в архиве {actual.get('version')} != {expected['version']}")
    if actual.get("file_count") != expected["file_count"]:
        problems.append(f"файлов в архиве {actual.get('file_count')} != {expected['file_count']}")
    archived = {entry["path"]: entry["sha256"] for entry in actual.get("files", [])}
    fresh = {entry["path"]: entry["sha256"] for entry in expected["files"]}
    for path in sorted(set(fresh) - set(archived)):
        problems.append(f"нет в архиве: {path}")
    for path in sorted(set(archived) - set(fresh)):
        problems.append(f"лишний файл в архиве: {path}")
    for path in sorted(set(fresh) & set(archived)):
        if fresh[path] != archived[path]:
            problems.append(f"устарел в архиве: {path}")
    if problems:
        for problem in problems[:15]:
            print(f"ОШИБКА: {problem}")
        print(f"ИТОГ: архив устарел, проблем {len(problems)}")
        return 1
    print(f"ИТОГ: архив свежий: {target.relative_to(ROOT)} ({expected['file_count']} файлов, "
          f"{expected['total_bytes']} байт)")
    return 0


def build() -> int:
    """Собирает архив и печатает сводку."""
    files = collect_files()
    manifest = build_manifest(files)
    target = archive_path()
    write_archive(target, files, manifest)
    digest = file_digest(target)
    print(f"архив: {target.relative_to(ROOT)}")
    print(f"файлов: {manifest['file_count']}, суммарно байт: {manifest['total_bytes']}, "
          f"размер архива: {target.stat().st_size}")
    print(f"sha256: {digest}")
    return 0


def main(argv: list[str] | None = None) -> int:
    """Точка входа CLI."""
    parser = argparse.ArgumentParser(description="Архив поставки UOEE")
    parser.add_argument("--check", action="store_true", help="только проверить свежесть архива")
    args = parser.parse_args(argv)
    return check() if args.check else build()


if __name__ == "__main__":
    sys.exit(main())

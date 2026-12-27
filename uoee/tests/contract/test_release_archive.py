"""Архив поставки: разворачивается ли он и совпадает ли с версией продукта (§16)."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

import build_release  # noqa: E402  — инструмент сборки, проверяем его же правилами


def _version() -> str:
    return json.loads((ROOT / "version.json").read_text(encoding="utf-8"))["version"]


def test_archive_contains_deploy_files() -> None:
    """Dockerfile, compose и данные библиотеки обязаны попадать в архив.

    Регрессия 1.1.0: архив собирался без `Dockerfile` и `docker-compose.yml`,
    то есть «архив для деплоя» нельзя было развернуть как заявлено в README.
    """
    files = {path.as_posix() for path in build_release.collect_files()}
    for name in ("Dockerfile", "docker-compose.yml", "Makefile", "requirements.txt",
                 "version.json", "README.md", "pyproject.toml"):
        assert name in files, f"в архиве поставки нет {name}"
    assert any(name.startswith("ontology-pack/data/") for name in files)


def test_dockerfile_ships_library_and_tools() -> None:
    """Образ копирует библиотеку онтологий и CLI: иначе экран библиотеки пуст."""
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    copied = set(re.findall(r"^COPY (\S+) ", dockerfile, flags=re.MULTILINE))
    assert {"backend", "frontend", "contracts", "docs", "tools", "ontology-pack"} <= copied
    assert "UOEE_DATA_DIR=/data" in dockerfile
    assert "/api/v1/health" in dockerfile


def test_compose_image_tag_matches_product_version() -> None:
    """Тег образа в compose не отстаёт от `version.json`."""
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    tag = re.search(r"^\s+image:\s*(\S+)$", compose, flags=re.MULTILINE)
    assert tag, "в docker-compose.yml нет образа"
    assert tag.group(1) == f"uoee:{_version()}", "тег образа не совпадает с версией продукта"

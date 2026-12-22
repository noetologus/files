"""Contract for tools/asset-versions.py: ?v= is the content hash of its file.

The failure this pins is the stand12 deploy: JS changed, ?v= did not, and a
7-day max-age served the old module from the browser cache.
"""
from __future__ import annotations

import hashlib
import subprocess
import sys
from pathlib import Path

TOOL = Path(__file__).resolve().parent.parent / "tools" / "asset-versions.py"


def run(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(TOOL), *args, "--root", str(root)],
        capture_output=True, text=True, check=False,
    )


def make_tree(root: Path) -> None:
    (root / "assets" / "synth").mkdir(parents=True)
    (root / "assets" / "engines").mkdir(parents=True)
    (root / "assets" / "a.js").write_text("export const a = 1;\n", encoding="utf-8")
    (root / "assets" / "synth" / "b.js").write_text("export const b = 2;\n", encoding="utf-8")
    (root / "assets" / "engines" / "worker.js").write_text(
        'importScripts("../a.js?v=1", "../synth/b.js?v=1");\n', encoding="utf-8")
    (root / "index.html").write_text(
        '<script src="assets/a.js?v=1"></script>\n'
        '<script src="assets/engines/worker.js?v=1"></script>\n', encoding="utf-8")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:10]


def test_write_makes_versions_match_content(tmp_path: Path) -> None:
    make_tree(tmp_path)
    assert run(tmp_path, "--check").returncode == 1
    assert run(tmp_path, "--write").returncode == 0
    assert run(tmp_path, "--check").returncode == 0

    html = (tmp_path / "index.html").read_text(encoding="utf-8")
    assert f'assets/a.js?v={digest(tmp_path / "assets" / "a.js")}' in html
    worker = (tmp_path / "assets" / "engines" / "worker.js").read_text(encoding="utf-8")
    assert f'../a.js?v={digest(tmp_path / "assets" / "a.js")}' in worker
    assert f'../synth/b.js?v={digest(tmp_path / "assets" / "synth" / "b.js")}' in worker


def test_edited_module_without_new_version_fails(tmp_path: Path) -> None:
    make_tree(tmp_path)
    run(tmp_path, "--write")
    module = tmp_path / "assets" / "a.js"
    module.write_text("export const a = 42;\n", encoding="utf-8")
    result = run(tmp_path, "--check")
    assert result.returncode == 1
    assert "does not match the file content" in result.stdout
    assert run(tmp_path, "--write").returncode == 0
    assert run(tmp_path, "--check").returncode == 0


def test_page_links_are_not_versioned(tmp_path: Path) -> None:
    make_tree(tmp_path)
    page = tmp_path / "other.html"
    page.write_text('<a href="index.html?v=240">stand</a>\n', encoding="utf-8")
    assert run(tmp_path, "--write").returncode == 0
    assert 'href="index.html?v=240"' in page.read_text(encoding="utf-8")


def test_json_registry_ref_is_versioned(tmp_path: Path) -> None:
    make_tree(tmp_path)
    registry = tmp_path / "assets" / "engines" / "registry.json"
    registry.write_text('{"adapter": "highs/adapter.mjs?v=244"}\n', encoding="utf-8")
    (tmp_path / "assets" / "engines" / "highs").mkdir(parents=True, exist_ok=True)
    (tmp_path / "assets" / "engines" / "highs" / "adapter.mjs").write_text("export default 2;\n", encoding="utf-8")
    assert run(tmp_path, "--write").returncode == 0
    token = digest(tmp_path / "assets" / "engines" / "highs" / "adapter.mjs")
    assert f'"adapter": "highs/adapter.mjs?v={token}"' in registry.read_text(encoding="utf-8")
    assert run(tmp_path, "--check").returncode == 0


def test_missing_target_is_reported(tmp_path: Path) -> None:
    make_tree(tmp_path)
    (tmp_path / "index.html").write_text(
        '<script src="assets/gone.js?v=1"></script>\n', encoding="utf-8")
    result = run(tmp_path, "--check")
    assert result.returncode == 1
    assert "does not resolve" in result.stdout

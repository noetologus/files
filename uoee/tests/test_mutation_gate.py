"""§21.4 п.29: мутационный гейт обязан возвращать исходники и не идти параллельно."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import mutation_gate as gate  # noqa: E402


@pytest.fixture()
def sandbox(tmp_path, monkeypatch):
    """Копия целевых модулей: тест не трогает рабочие исходники."""
    for module in gate.TARGETS:
        target = tmp_path / module
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text((ROOT / module).read_text(encoding="utf-8"), encoding="utf-8")
    monkeypatch.setattr(gate, "ROOT", tmp_path)
    return tmp_path


def test_restore_returns_pristine_source(sandbox) -> None:
    """После мутации файл возвращается байт в байт, иначе гейт испортил бы дерево."""
    originals = gate.snapshot()
    path = sandbox / "backend/core/operations.py"
    mutant = gate.candidates(path, 1)[0]
    path.write_text(gate.apply(originals["backend/core/operations.py"], mutant), encoding="utf-8")
    assert path.read_text(encoding="utf-8") != originals["backend/core/operations.py"]
    assert gate.restore(originals) == []
    assert path.read_text(encoding="utf-8") == originals["backend/core/operations.py"]


def test_restore_reports_unwritable_module(sandbox, monkeypatch) -> None:
    """Если запись не удалась, гейт обязан сообщить модуль, а не молчать."""
    originals = gate.snapshot()
    path = sandbox / "backend/services/diff.py"
    path.write_text("испорчено", encoding="utf-8")
    monkeypatch.setattr(Path, "write_text", lambda *_a, **_k: None)
    monkeypatch.setattr(gate, "digest", lambda text: text)
    assert gate.restore(originals) == ["backend/services/diff.py"]


def test_second_run_is_refused(sandbox) -> None:
    """Параллельный запуск запрещён: два гейта правят одни файлы."""
    with gate.lock():
        with pytest.raises(SystemExit):
            with gate.lock():
                pass


def test_candidates_are_deterministic() -> None:
    """Мутатор детерминирован: один и тот же набор при повторном запуске."""
    path = ROOT / "backend/services/search.py"
    first = [m.__dict__ for m in gate.candidates(path, 5)]
    assert first == [m.__dict__ for m in gate.candidates(path, 5)]
    assert first

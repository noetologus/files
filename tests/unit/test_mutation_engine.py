"""The mutation engine: mutant generation, source repair, probe timeouts."""
from __future__ import annotations

import sys

import pytest

from s2m_atlas.eval import mutate_code as M

PY_SOURCE = '''\
def ratio(a, b):
    if a > b:
        return a / b + 1
    return a * 2


def flag(x, y):
    return x and y
'''

JS_SOURCE = '''\
// a comment with === and + 0
export function pick(a) {
  /* block === */
  if (a === 1) {
    return a + 1;
  }
  return null;
}
'''


def _targets(tmp_path, monkeypatch, py_text=PY_SOURCE, js_text=JS_SOURCE):
    py = tmp_path / "ladder.py"
    py.write_text(py_text, encoding="utf-8")
    js = tmp_path / "ladder.js"
    js.write_text(js_text, encoding="utf-8")
    monkeypatch.setattr(M, "ROOT", tmp_path)
    monkeypatch.setattr(M, "PY_TARGETS", [py])
    monkeypatch.setattr(M, "JS_TARGETS", [js])
    return py, js


def test_python_mutants_cover_all_six_operators(tmp_path, monkeypatch):
    _targets(tmp_path, monkeypatch)
    mutants = M.py_mutants()
    assert {m.operator for m in mutants} == {
        "flip-compare", "arithmetic", "constant", "negate-condition", "return-none", "boolean"}
    assert all(m.replacement != m.original for m in mutants)
    assert all(m.line > 0 for m in mutants)
    assert all(m.id.startswith("py-ladder-") for m in mutants)


def test_javascript_mutants_skip_comments(tmp_path, monkeypatch):
    _targets(tmp_path, monkeypatch)
    mutants = M.js_mutants()
    assert mutants, "the sample script must yield mutants"
    for mutant in mutants:
        first_line = mutant.replacement.splitlines()[0]
        assert "// a comment" in first_line, "the comment line is never the mutation site"


def test_in_comment_detects_line_and_block_comments():
    assert M._in_comment("// x === 1", 6) is True
    assert M._in_comment("/* x === 1 */", 6) is True
    assert M._in_comment("const a = x === 1;", 12) is False
    assert M._in_comment("/* done */ const a = x === 1;", 25) is False


def test_pristine_returns_none_for_an_untracked_path():
    assert M._pristine("s2m_atlas/no_such_module.py") is None


def test_restore_orphans_puts_the_committed_source_back():
    if not (M.ROOT / ".git").exists():
        pytest.skip("archive without .git: the repair reads the committed blob")
    target = "s2m_atlas/math/ladder.py"
    path = M.ROOT / target
    pristine = M._pristine(target)
    assert pristine is not None
    try:
        path.write_text("def build():\n    return None\n", encoding="utf-8")
        assert M._restore_orphans([target]) == [target]
        assert path.read_text(encoding="utf-8") == pristine
        assert M._restore_orphans([target]) == [], "a clean target needs no repair"
    finally:
        path.write_text(pristine, encoding="utf-8")


def test_probe_timeout_kills_the_group_and_reports_a_kill():
    killed, detail = M._run([sys.executable, "-c", "import time; time.sleep(30)"], timeout=0.3)
    assert killed is True
    assert "timeout" in detail


def test_probe_reports_the_exit_status_of_a_short_command():
    killed, _ = M._run([sys.executable, "-c", "raise SystemExit(3)"], timeout=5)
    assert killed is True
    killed, _ = M._run([sys.executable, "-c", "print('ok')"], timeout=5)
    assert killed is False

#!/usr/bin/env python3
"""Мутационный гейт G11 (§21.4 п.29): мутанты в критических модулях должны гибнуть.

Гейт делает то, что заявляет: берёт исходник модуля, подменяет один оператор
сравнения/логики, запускает целевые тесты и требует, чтобы они упали. Выживший
мутант — это место, где тесты не проверяют поведение.

Мутатор намеренно простой и детерминированный: правки по токенам, без внешних
зависимостей и без случайности. Порог — доля убитых мутантов.
"""
from __future__ import annotations

import argparse
import fcntl
import hashlib
import io
import json
import signal
import subprocess
import sys
import time
import tokenize
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Модуль → тесты, которые обязаны заметить поломку его логики.
TARGETS: dict[str, list[str]] = {
    "backend/services/diff.py": ["tests/test_composition_diff_ai.py"],
    "backend/core/operations.py": ["tests/test_editing.py"],
    "backend/services/search.py": ["tests/test_ui_support.py", "tests/test_semantic_zoom.py"],
    "backend/ir/models.py": ["tests/unit/test_core_ir.py", "tests/test_ir_and_adapters.py"],
}
OPERATORS = {"==": "!=", "!=": "==", "<=": "<", ">=": ">", "<": ">=", ">": "<=",
             "and": "or", "or": "and", "in": "not in", "not in": "in"}
# Порог из §21.4: не менее 90 % убитых мутантов на выбранном наборе.
THRESHOLD = 0.9
MAX_MUTANTS_PER_MODULE = 6


@dataclass
class Mutant:
    """Один мутант: строка, столбец, исходный и подменённый оператор."""

    line: int
    column: int
    before: str
    after: str


def candidates(path: Path, limit: int) -> list[Mutant]:
    """Первые `limit` мутантов файла: стабильный порядок сверху вниз."""
    source = path.read_text(encoding="utf-8")
    found: list[Mutant] = []
    for token in tokenize.generate_tokens(io.StringIO(source).readline):
        replacement = OPERATORS.get(token.string)
        if replacement is None or token.type not in (tokenize.OP, tokenize.NAME):
            continue
        found.append(Mutant(token.start[0], token.start[1], token.string, replacement))
        if len(found) >= limit:
            break
    return found


def apply(source: str, mutant: Mutant) -> str:
    """Подставляет оператор мутанта в исходник по позиции токена."""
    lines = source.splitlines(keepends=True)
    line = lines[mutant.line - 1]
    lines[mutant.line - 1] = line[:mutant.column] + mutant.after + line[mutant.column + len(mutant.before):]
    return "".join(lines)


def run_tests(tests: list[str]) -> bool:
    """True, если тесты прошли: значит мутант выжил."""
    result = subprocess.run([sys.executable, "-m", "pytest", *tests, "-x", "-q",
                             "-o", "addopts=", "-p", "no:warnings"],
                            cwd=ROOT, capture_output=True, text=True, check=False, timeout=900)
    return result.returncode == 0


def digest(text: str) -> str:
    """Отпечаток исходника: восстановление проверяется, а не предполагается."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def snapshot() -> dict[str, str]:
    """Исходники целевых модулей до мутаций."""
    return {module: (ROOT / module).read_text(encoding="utf-8") for module in TARGETS}


def restore(originals: dict[str, str]) -> list[str]:
    """Возвращает исходники и сообщает модули, которые не удалось восстановить."""
    broken: list[str] = []
    for module, source in originals.items():
        path = ROOT / module
        if path.read_text(encoding="utf-8") != source:
            path.write_text(source, encoding="utf-8")
        if digest(path.read_text(encoding="utf-8")) != digest(source):
            broken.append(module)
    return broken


class lock:
    """Эксклюзивная блокировка: два гейта не должны править один файл одновременно."""

    PATH = ROOT / ".mutation-gate.lock"

    def __enter__(self) -> "lock":
        self.handle = self.PATH.open("w", encoding="utf-8")
        try:
            fcntl.flock(self.handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.handle.close()
            raise SystemExit("мутационный гейт уже запущен: параллельный запуск запрещён") from None
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
        return self

    def __exit__(self, *_exc: object) -> None:
        fcntl.flock(self.handle, fcntl.LOCK_UN)
        self.handle.close()


def main(argv: list[str] | None = None) -> int:
    """Точка входа гейта."""
    parser = argparse.ArgumentParser(description="Мутационный гейт G11")
    parser.add_argument("--check", action="store_true", help="проверить конфигурацию без запуска")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--limit", type=int, default=MAX_MUTANTS_PER_MODULE)
    parser.add_argument("--log", default="", help="путь для отчёта (ci/logs/<ts>/G11.log)")
    args = parser.parse_args(argv)

    problems: list[str] = []
    for module, tests in TARGETS.items():
        if not (ROOT / module).exists():
            problems.append(f"нет модуля {module}")
        for test in tests:
            if not (ROOT / test).exists():
                problems.append(f"нет теста {test}")
    if problems:
        print("конфигурация мутаций неверна: " + "; ".join(problems))
        return 2
    if args.check:
        total = sum(len(candidates(ROOT / module, args.limit)) for module in TARGETS)
        print(f"мутационный гейт: модулей {len(TARGETS)}, мутантов {total}, порог {THRESHOLD:.0%}")
        return 0

    started = time.perf_counter()
    report: list[dict[str, object]] = []
    killed = 0
    total = 0
    originals = snapshot()
    broken: list[str] = []
    with lock():
        try:
            for module, tests in TARGETS.items():
                path = ROOT / module
                source = originals[module]
                for mutant in candidates(path, args.limit):
                    total += 1
                    path.write_text(apply(source, mutant), encoding="utf-8")
                    try:
                        survived = run_tests(tests)
                    finally:
                        path.write_text(source, encoding="utf-8")
                    killed += 0 if survived else 1
                    report.append({"module": module, "line": mutant.line, "before": mutant.before,
                                   "after": mutant.after, "status": "survived" if survived else "killed"})
                    print(f"{module}:{mutant.line} {mutant.before}->{mutant.after} "
                          f"{'ВЫЖИЛ' if survived else 'убит'}")
        finally:
            broken = restore(originals)
    if broken:
        print("не удалось восстановить исходники: " + ", ".join(broken))
        return 1
    rate = killed / total if total else 0.0
    elapsed = round(time.perf_counter() - started, 1)
    verdict = "ok" if rate >= THRESHOLD else "fail"
    payload = {"mutants": total, "killed": killed, "rate": round(rate, 3),
               "threshold": THRESHOLD, "seconds": elapsed, "verdict": verdict, "report": report}
    if args.log:
        target = ROOT / args.log
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    print(f"убито {killed}/{total} мутантов ({rate:.0%}), порог {THRESHOLD:.0%}, {elapsed} с: {verdict}")
    return 0 if verdict == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())

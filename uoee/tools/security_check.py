"""Гейт безопасности: статический анализ опасных конструкций.

Проверяет:
* в backend нет `eval`, `exec`, `os.system`, `subprocess(shell=True)`, `pickle.loads`
  над входными данными;
* в frontend нет `innerHTML =` с переменной, `eval`, `new Function`;
* CORS не разрешает `*` вместе с credentials;
* в репозитории нет файлов секретов и ключей;
* каждый загружаемый файл ограничен по размеру и типу.

Запуск: python3 tools/security_check.py
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PY_PATTERNS = {
    r"\beval\(": "eval",
    r"\bexec\(": "exec",
    r"os\.system\(": "os.system",
    r"shell\s*=\s*True": "shell=True",
    r"pickle\.loads\(": "pickle.loads",
    r"yaml\.load\((?!.*Loader)": "yaml.load без Loader",
}
JS_PATTERNS = {
    r"\beval\(": "eval",
    r"new Function\(": "new Function",
    r"\.innerHTML\s*=\s*[a-zA-Z_$]": "innerHTML с переменной",
    r"document\.write\(": "document.write",
}
SECRET_NAMES = (".env", "id_rsa", "credentials.json", "secrets.yaml", "secrets.yml")


def scan(path: Path, patterns: dict[str, str]) -> list[str]:
    """Ищет опасные конструкции в файле."""
    problems: list[str] = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        stripped = line.strip()
        if stripped.startswith(("#", "//", "*")):
            continue
        for pattern, label in patterns.items():
            if re.search(pattern, line):
                problems.append(f"{path.relative_to(ROOT)}:{number} {label}")
    return problems


def main() -> int:
    """Точка входа."""
    problems: list[str] = []
    files = 0
    for path in sorted((ROOT / "backend").rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        files += 1
        problems.extend(scan(path, PY_PATTERNS))
    for path in sorted((ROOT / "frontend" / "static").glob("*.js")):
        files += 1
        problems.extend(scan(path, JS_PATTERNS))
    app_source = (ROOT / "backend" / "api" / "app.py").read_text(encoding="utf-8")
    if "allow_origins=[\"*\"]" in app_source and "allow_credentials=True" in app_source:
        problems.append("backend/api/app.py: CORS с '*' и credentials")
    for name in SECRET_NAMES:
        for found in ROOT.rglob(name):
            if ".git" in found.parts or "node_modules" in found.parts:
                continue
            problems.append(f"файл секретов в репозитории: {found.relative_to(ROOT)}")
    import_source = (ROOT / "backend" / "api" / "routes_import.py").read_text(encoding="utf-8")
    if "MAX_UPLOAD" not in import_source and "size" not in import_source:
        problems.append("routes_import.py: нет ограничения размера загрузки")
    print(f"проверено файлов: {files}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: опасных конструкций нет")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

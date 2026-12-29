"""Проверяет, что браузеры Playwright действительно установлены.

Модуль `playwright` может стоять без загруженных браузеров: в этом случае
браузерные гейты обязаны сообщить SKIP, а не падать на запуске Chromium.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path


def browsers_present() -> bool:
    """True, если в кеше Playwright есть исполняемый файл браузера."""
    roots = [os.environ.get("PLAYWRIGHT_BROWSERS_PATH"), str(Path.home() / ".cache" / "ms-playwright"),
             "/root/.cache/ms-playwright"]
    for raw in roots:
        if not raw:
            continue
        root = Path(raw)
        try:
            candidates = list(root.glob("chromium*/chrome-linux*/chrome")) + \
                list(root.glob("chromium*/chrome-headless-shell-linux*/chrome-headless-shell"))
        except OSError:
            continue
        if any(candidate.is_file() for candidate in candidates):
            return True
    return False


def main() -> int:
    """Выход 0 — браузеры есть, 1 — их нет (гейт покажет SKIP)."""
    ready = browsers_present()
    print("браузеры Playwright: установлены" if ready else "браузеры Playwright: не установлены")
    return 0 if ready else 1


if __name__ == "__main__":
    sys.exit(main())

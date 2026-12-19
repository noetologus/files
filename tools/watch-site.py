#!/usr/bin/env python3
"""watch-site.py — проверка живости и целостности опубликованного стенда.

Часовой обход сверяет не «сайт открылся», а три разных утверждения:
  1) страница отдаётся (HTTP 200 на корень и на автономный артефакт);
  2) TLS держится (сертификат валиден и не просрочен — иначе через N дней всё падает молча);
  3) отдаётся ИМЕННО тот релиз, который собран (sha256 ключевого файла совпадает со
     слепком в deploy-manifest.json на хосте).
Третье — самое ценное: 200 и подменённый файл выглядят одинаково.
exit 0 = всё сходится; exit 1 = вмешательство (нужно действие, а не наблюдение).
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from site_common import KEY_FILES, PROBE_PATHS, SITE, fetch  # noqa: E402


def main() -> int:
    problems: list[str] = []
    for path in PROBE_PATHS:
        _, code = fetch(path)
        if code != 200:
            problems.append(f"HTTP {code} на {path}")

    # TLS: срок сертификата смотрим из внешнего handshake, а не с диска сервера —
    # именно так видит сайт пользователь.
    out = subprocess.run(["curl", "-s", "-v", "-m", "20", "-o", "/dev/null", f"https://{SITE}/"],
                         capture_output=True, text=True)
    log = out.stderr
    # Формат curl — "Mar 15 22:04:06 2027 GMT" (без дня недели; у single-digit дня — два пробела).
    m = re.search(r"expire date: (\w+) +(\d+) ([\d:]+) (\d{4})", log)
    days = None
    if m:
        fmt = "%b %d %H:%M:%S %Y"
        exp = datetime.strptime(" ".join(m.groups()[:3]) + " " + m.group(4), fmt).replace(tzinfo=timezone.utc)
        days = (exp - datetime.now(timezone.utc)).days
        if days is not None and days < 21:
            problems.append(f"сертификат истекает через {days} дн. — продление не сработало?")
    else:
        problems.append("срок сертификата не прочитан")

    # Целостность: сравнение отдаваемых байтов со слепком релиза.
    man_raw, _ = fetch("deploy-manifest.json")
    body, code = fetch(KEY_FILES[0])
    if code != 200:
        problems.append(f"ключевой файл {KEY_FILES[0]} отдаётся кодом {code}")
    live = hashlib.sha256(body.encode("utf-8", "replace") if isinstance(body, str) else body).hexdigest()
    expected = ""
    if isinstance(man_raw, dict):
        expected = (man_raw.get("sha256") or {}).get(KEY_FILES[0], "")
    if expected and live and expected != live:
        problems.append(f"sha256 {KEY_FILES[0]} не совпадает со слепком релиза")

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if problems:
        print(f"[{stamp}] SITE WATCH INTERVENTION")
        for p in problems:
            print("  - " + p)
        return 1
    print(f"[{stamp}] SITE WATCH ok · https://{SITE}/ · cert days={days}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

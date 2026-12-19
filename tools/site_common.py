#!/usr/bin/env python3
"""site_common.py — общие константы и доступ к опубликованному стенду.

Вынесено, чтобы tools/watch-site.py и tools/site-integrity.py проверяли ОДНО и ТО ЖЕ
и не разъезжались при смене домена или артефакта (два списка путей — это два источника
истины, а значит будущий обход, который ловит не то).
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request

SITE = "math-stand.emd.energy"
BASE = f"https://{SITE}/"
#: пути, обязанные отдаваться: индекс, страницы синтеза и автономный артефакт
PROBE_PATHS = ("", "index.html", "synthesis.html", "mathesis.html", "nexus.html",
               "atlas.html", "u3ve-standalone.html", "u3ve-synthesis-standalone.html",
               "assets/synth/problem.js", "assets/style.css")
#: файл, по которому сверяется целостность релиза (содержит правки v20)
KEY_FILES = ("assets/synth/problem.js", "u3ve-standalone.html")


def fetch(rel: str) -> tuple[object, int]:
    """Вернуть (тело, код). Тело — str; при разборе JSON — dict при удаче str."""
    url = BASE + rel.lstrip("/")
    try:
        with urllib.request.urlopen(url, timeout=25) as r:  # noqa: S310 — свой домен
            body = r.read().decode("utf-8", "replace")
            code = r.status
    except urllib.error.HTTPError as e:
        return "", e.code
    except Exception as e:  # сеть/таймаут — это тоже наблюдение, а не падение обхода
        return f"ERR {e}", 0
    if rel.endswith(".json"):
        try:
            return json.loads(body), code
        except Exception:
            pass
    return body, code

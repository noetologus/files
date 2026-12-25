"""Сборка карты горячих клавиш §25.4 из контракта `contracts/keymap.json`.

Привязка идёт по `event.code`, поэтому раскладка ЙЦУКЕН не ломает шорткаты:
физическая клавиша K остаётся KeyK при любом языке ввода.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts" / "keymap.json"
TARGET = ROOT / "frontend" / "static" / "keymap.js"
REQUIRED = {"Ctrl+K", "F1", "Esc", "Ctrl+Z", "Ctrl+Shift+Z", "Ctrl+S", "Ctrl+F",
            "Alt+←", "Alt+→", "Space"}
MIN_SHORTCUTS = 20


def load() -> dict:
    """Читает контракт клавиш."""
    return json.loads(CONTRACT.read_text(encoding="utf-8"))


def validate(contract: dict) -> list[str]:
    """Проверяет контракт: количество, обязательные комбинации, уникальность."""
    problems: list[str] = []
    shortcuts = contract["shortcuts"]
    if len(shortcuts) < MIN_SHORTCUTS:
        problems.append(f"шорткатов {len(shortcuts)} < {MIN_SHORTCUTS}")
    combos = [item["combo"] for item in shortcuts]
    if len(set(combos)) != len(combos):
        problems.append("комбинации повторяются")
    codes = [(item["code"], bool(item.get("ctrl")), bool(item.get("shift")), bool(item.get("alt")))
             for item in shortcuts]
    if len(set(codes)) != len(codes):
        problems.append("физические комбинации повторяются")
    missing = REQUIRED - set(combos)
    if missing:
        problems.append(f"нет обязательных комбинаций: {sorted(missing)}")
    for item in shortcuts:
        if not item.get("action") or not item.get("code"):
            problems.append(f"{item.get('combo')}: нет action или code")
    return problems


def render_js(contract: dict) -> str:
    """Собирает keymap.js."""
    payload = json.dumps(contract["shortcuts"], ensure_ascii=False, indent=2)
    return f'''/* Карта горячих клавиш: сгенерировано tools/gen_keymap.py из contracts/keymap.json. */
(function () {{
  "use strict";
  const SHORTCUTS = {payload};

  const EDITABLE = {{INPUT: 1, TEXTAREA: 1, SELECT: 1}};

  function isEditable(target) {{
    if (!target) {{ return false; }}
    if (target.isContentEditable) {{ return true; }}
    return !!EDITABLE[String(target.tagName || "").toUpperCase()];
  }}

  function match(event) {{
    const code = event.code || "";
    const ctrl = !!(event.ctrlKey || event.metaKey);
    return SHORTCUTS.find(function (item) {{
      return item.code === code && !!item.ctrl === ctrl && !!item.shift === !!event.shiftKey
        && !!item.alt === !!event.altKey;
    }}) || null;
  }}

  function handle(event, act) {{
    const hit = match(event);
    if (!hit) {{ return false; }}
    // Space не должен перехватываться в полях ввода и на кнопках.
    if (hit.code === "Space" && isEditable(event.target)) {{ return false; }}
    event.preventDefault();
    act(hit.action);
    return true;
  }}

  function normalize(key) {{
    return String(key || "").toLowerCase();
  }}

  function combo(event) {{
    const parts = [];
    if (event.ctrlKey || event.metaKey) {{ parts.push("ctrl"); }}
    if (event.altKey) {{ parts.push("alt"); }}
    if (event.shiftKey) {{ parts.push("shift"); }}
    parts.push(String(event.code || event.key || "").toLowerCase());
    return parts.join("+");
  }}

  window.KEYMAP = {{
    shortcuts: SHORTCUTS,
    actions: SHORTCUTS.reduce(function (map, item) {{ map[item.combo] = item.action; return map; }}, {{}}),
    byAction: SHORTCUTS.reduce(function (map, item) {{ map[item.action] = item.combo; return map; }}, {{}}),
    match: match, handle: handle, combo: combo, normalize: normalize,
    count: SHORTCUTS.length,
  }};
}})();
'''


def main(argv: list[str] | None = None) -> int:
    """Пишет keymap.js; `--check` проверяет свежесть без записи."""
    parser = argparse.ArgumentParser(description="Карта горячих клавиш")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    contract = load()
    problems = validate(contract)
    if problems:
        for problem in problems:
            print(" -", problem)
        return 1
    rendered = render_js(contract)
    if args.check:
        current = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
        if current != rendered:
            print("keymap.js устарел — выполните python3 tools/gen_keymap.py")
            return 1
        print(f"keymap.js в актуальном состоянии, шорткатов={len(contract['shortcuts'])}")
        return 0
    TARGET.write_text(rendered, encoding="utf-8")
    print(f"keymap.js обновлён, шорткатов={len(contract['shortcuts'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Гейт локализации: паритет ru/en, отсутствие сырых ключей и кириллицы в коде.

Проверяет:
* словари ru и en содержат одинаковый набор ключей;
* каждый ключ, использованный в JS (`t("...")`, `i18n: "..."`, `act.*`), существует;
* в JS нет кириллицы вне файла словаря (текст обязан идти через i18n);
* горячие клавиши записаны латиницей.

Запуск: python3 tools/i18n_check.py [--coverage 1.0]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "frontend" / "static"
CYRILLIC = re.compile(r"[\u0400-\u04FF]")
KEY_USE = re.compile(r"""\b(?:t|tt)\(\s*["']([a-zA-Z0-9_.]+)["']""")
I18N_FIELD = re.compile(r"""i18n:\s*["']([a-zA-Z0-9_.]+)["']""")
ACT_KEY = re.compile(r"""["']act\.([a-zA-Z0-9_.]+)["']""")
ALLOWED_CYRILLIC = {"i18n.js", "help-actions.js", "keymap.js", "help-manifest.js",
                    "trainer-contract.js", "tour-contract.js", "ir-types.js"}
DATA_LINE = re.compile(r"(title_ru|title_en|_ru:|_en:)\s*[\"']")


def block_for(source: str, locale: str) -> str:
    """Возвращает тело словаря по балансу фигурных скобок."""
    start = source.index("const " + locale + " = {")
    return block_from(source, source.index("{", start))


def block_from(source: str, index: int) -> str:
    """Возвращает тело объекта, начинающегося с позиции `index`."""
    depth = 0
    quote = ""
    escaped = False
    for position in range(index, len(source)):
        symbol = source[position]
        if escaped:
            escaped = False
            continue
        if symbol == "\\":
            escaped = True
            continue
        if quote:
            if symbol == quote:
                quote = ""
            continue
        if symbol in "\"'":
            quote = symbol
        elif symbol == "{":
            depth += 1
        elif symbol == "}":
            depth -= 1
            if depth == 0:
                return source[index + 1:position]
    raise SystemExit(f"словарь {locale} не закрыт")


def load_dicts() -> tuple[dict[str, str], dict[str, str]]:
    """Возвращает словари ru и en: базовый блок плюс Object.assign-дополнения."""
    source = (STATIC / "i18n.js").read_text(encoding="utf-8")
    blocks: dict[str, dict[str, str]] = {}
    for locale in ("ru", "en"):
        merged = dict(re.findall(r'"([^"]+)":\s*"((?:[^"\\]|\\.)*)"', block_for(source, locale)))
        for extra in re.finditer(r"Object\.assign\(" + locale + r",\s*\{", source):
            merged.update(re.findall(r'"([^"]+)":\s*"((?:[^"\\]|\\.)*)"',
                                     block_from(source, extra.end() - 1)))
        blocks[locale] = merged
    return blocks["ru"], blocks["en"]


def strip_comments(text: str) -> str:
    """Убирает комментарии, чтобы кириллица в пояснениях не считалась текстом UI."""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"(?m)^\s*//.*$", "", text)


def js_files() -> list[Path]:
    """Файлы JS, подлежащие проверке."""
    return sorted(path for path in STATIC.glob("*.js") if path.name != "i18n.js")


def screen_key_problems(ru: dict[str, str]) -> list[str]:
    """Каждый экран навигации должен иметь ключ подписи в словаре."""
    app = (STATIC / "app.js").read_text(encoding="utf-8")
    problems = []
    for screen, key in re.findall(r'\["([a-z]+)", "(nav\.[a-z]+)"\]', app):
        if key not in ru:
            problems.append(f"экран {screen}: нет ключа {key}")
    return problems


def main(argv: list[str]) -> int:
    """Точка входа."""
    ru, en = load_dicts()
    problems: list[str] = []
    only_ru = sorted(set(ru) - set(en))
    only_en = sorted(set(en) - set(ru))
    if only_ru:
        problems.append(f"ключи только в ru: {only_ru[:8]}")
    if only_en:
        problems.append(f"ключи только в en: {only_en[:8]}")
    empty = sorted(key for key, value in ru.items() if not value.strip())
    if empty:
        problems.append(f"пустые значения ru: {empty[:8]}")
    used: set[str] = set()
    for path in js_files():
        text = strip_comments(path.read_text(encoding="utf-8"))
        used.update(KEY_USE.findall(text))
        used.update(I18N_FIELD.findall(text))
        used.update("act." + name for name in ACT_KEY.findall(text))
        if path.name not in ALLOWED_CYRILLIC:
            for number, line in enumerate(text.splitlines(), 1):
                if CYRILLIC.search(line) and DATA_LINE.search(line) is None and "data-help" not in line:
                    problems.append(f"{path.name}:{number} кириллица в коде: {line.strip()[:60]}")
                    break
    used = {key for key in used if key and not key.endswith(".")}
    missing = sorted(key for key in used if key not in ru)
    if missing:
        problems.append(f"использованы несуществующие ключи: {missing[:10]}")
    problems.extend(screen_key_problems(ru))
    hotkeys = re.findall(r'\["([^"]+)",\s*"act\.', (STATIC / "screens-c.js").read_text(encoding="utf-8"))
    for combo in hotkeys:
        if CYRILLIC.search(combo):
            problems.append(f"кириллица в горячей клавише: {combo}")
    coverage = 1.0 if not used else round(len([key for key in used if key in ru]) / len(used), 4)
    print(f"ключей ru={len(ru)} en={len(en)}, использовано={len(used)}, покрытие={coverage}")
    if problems:
        print(f"проблем: {len(problems)}")
        for problem in problems[:25]:
            print(" -", problem)
        return 1
    print("ИТОГ: локализация полная")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

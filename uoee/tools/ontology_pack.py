"""CLI библиотеки онтологий: каталог, загрузка, проверка целостности, установка в конструктор.

Примеры:
    python3 tools/ontology_pack.py list
    python3 tools/ontology_pack.py fetch --tier seed --write
    python3 tools/ontology_pack.py verify
    python3 tools/ontology_pack.py install --tier seed
    python3 tools/ontology_pack.py check
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.core.errors import UoeeError  # noqa: E402
from backend.services.ontology_packs import (  # noqa: E402
    DATA_DIR, OntologyLibrary, catalog_summary, load_catalog, pack_root, sha256_file,
)


def _session():
    from backend.db.session import init_db, session_scope

    init_db()
    return session_scope()


def cmd_list(args: argparse.Namespace) -> int:
    """Печатает каталог: уровень, домен, лицензия, наличие файла."""
    library = OntologyLibrary(root=pack_root())
    installed: dict[str, dict] = {}
    if args.with_state:
        with _session() as session:
            installed = OntologyLibrary(session=session).installed()
    print(f"{'id':32} {'tier':9} {'domain':22} {'MB':>6}  состояние")
    for pack in library.packs():
        path = library.path_for(pack)
        size = f"{path.stat().st_size / 1e6:.2f}" if path.is_file() else "—"
        state = "установлен" if pack.id in installed else ("файл есть" if path.is_file() else "нет файла")
        print(f"{pack.id:32} {pack.tier:9} {pack.domain[:22]:22} {size:>6}  {state}")
    summary = catalog_summary(pack_root())
    print(f"\nвсего пакетов: {summary['packs']} (seed {summary['seed']}, extended {summary['extended']}), "
          f"файлов на диске: {summary['available']}")
    return 0


def _write_catalog(root: Path, updates: dict[str, dict]) -> None:
    """Обновляет sha256/bytes в каталоге после загрузки."""
    path = root / "catalog.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    for raw in data["packs"]:
        change = updates.get(raw["id"])
        if change:
            raw["sha256"] = change["sha256"]
            raw["bytes"] = change["bytes"]
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def cmd_fetch(args: argparse.Namespace) -> int:
    """Скачивает онтологии: seed — в data/ (поставка), extended — в cache/."""
    root = pack_root()
    library = OntologyLibrary(root=root)
    packs = [library.entry(args.id)] if args.id else library.packs(args.tier)
    updates: dict[str, dict] = {}
    failed = 0
    for pack in packs:
        target = library.path_for(pack) if pack.tier == "seed" else library.cache / pack.filename
        if target.is_file() and not args.force:
            sha = sha256_file(target)
            updates[pack.id] = {"sha256": sha, "bytes": target.stat().st_size}
            print(f"есть: {pack.id} ({target.stat().st_size} B)")
            continue
        try:
            info = library.download(pack)
        except UoeeError as error:
            failed += 1
            print(f"ошибка: {pack.id}: {error.code} {error.detail}")
            continue
        source = Path(info["path"])
        if pack.tier == "seed":
            (root / DATA_DIR).mkdir(parents=True, exist_ok=True)
            final = root / DATA_DIR / pack.filename
            final.write_bytes(source.read_bytes())
            source.unlink()
            print(f"скачано: {pack.id} → {final.relative_to(root)} ({info['bytes']} B)")
        else:
            print(f"скачано: {pack.id} → {source.relative_to(root)} ({info['bytes']} B)")
        updates[pack.id] = {"sha256": info["sha256"], "bytes": info["bytes"]}
    if updates and not args.dry_run:
        _write_catalog(root, updates)
        print(f"каталог обновлён: {len(updates)} записей")
    return 1 if failed else 0


def cmd_verify(args: argparse.Namespace) -> int:
    """Проверяет sha256 файлов на диске (офлайн)."""
    library = OntologyLibrary(root=pack_root())
    problems = 0
    checked = 0
    for pack in library.packs(args.tier):
        path = library.path_for(pack)
        if not path.is_file():
            if pack.tier == "seed" and args.require_seed:
                print(f"нет файла: {pack.id} ({path})")
                problems += 1
            continue
        checked += 1
        actual = sha256_file(path)
        if pack.sha256 and actual != pack.sha256:
            print(f"хеш не совпал: {pack.id}: ожидался {pack.sha256}, получен {actual}")
            problems += 1
        elif not pack.sha256:
            print(f"не закреплён: {pack.id} sha256={actual}")
            problems += 1
    print(f"проверено файлов: {checked}, проблем: {problems}")
    return 1 if problems else 0


def cmd_install(args: argparse.Namespace) -> int:
    """Импортирует онтологии в workspace библиотеки."""
    with _session() as session:
        library = OntologyLibrary(session=session)
        ids = [args.id] if args.id else None
        results = library.install_many(ids, tier=args.tier, actor="library")
        installed = 0
        for item in results:
            if item.get("state") in (None, "imported", "reused") or "model_id" in item:
                installed += 1
                counters = item.get("counters") or {}
                print(f"установлен: {item['pack_id']} → модель {item['model_id']} "
                      f"(элементов {counters.get('elements', '?')}, связей {counters.get('edges', '?')})")
            else:
                print(f"пропуск: {item.get('pack_id')}: {item.get('state')} {item.get('detail', '')[:160]}")
        print(f"итого установлено: {installed} из {len(results)}")
    return 0 if installed else 1


def cmd_status(args: argparse.Namespace) -> int:
    """Каталог с состоянием установки (JSON)."""
    with _session() as session:
        status = OntologyLibrary(session=session).status()
    print(json.dumps(status, ensure_ascii=False, indent=1))
    return 0


def _repin(root: Path, packs: list) -> dict[str, dict]:
    """Пересчитывает sha256 и размер файлов, лежащих на диске."""
    library = OntologyLibrary(root=root)
    updates: dict[str, dict] = {}
    for pack in packs:
        path = library.path_for(pack)
        if path.is_file():
            updates[pack.id] = {"sha256": sha256_file(path), "bytes": path.stat().st_size}
    return updates


def cmd_bundle(args: argparse.Namespace) -> int:
    """Собирает архив расширенных онтологий из кэша для офлайн-поставки."""
    root = pack_root()
    library = OntologyLibrary(root=root)
    present = [(pack, library.cache / pack.filename) for pack in library.packs("extended")]
    present = [(pack, path) for pack, path in present if path.is_file()]
    if not present:
        print("в кэше нет расширенных онтологий: сначала fetch --tier extended")
        return 1
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    manifest = {"schema": "uoee.ontology-bundle/1.0", "packs": []}
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for pack, path in present:
            archive.write(path, f"cache/{pack.filename}")
            manifest["packs"].append({"id": pack.id, "filename": pack.filename,
                                      "sha256": sha256_file(path), "bytes": path.stat().st_size})
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=1))
    total = out.stat().st_size
    print(f"архив: {out} ({len(present)} онтологий, {total} B)")
    print("распаковка: unzip -o <архив> -d ontology-pack/ && python3 tools/ontology_pack.py verify")
    return 0


def cmd_check(args: argparse.Namespace) -> int:
    """Гейт: каталог согласован, seed-файлы на месте и разбираются как RDF."""
    root = pack_root()
    packs = load_catalog(root)
    if getattr(args, "repin", False):
        updates = _repin(root, packs)
        _write_catalog(root, updates)
        print(f"каталог перезакреплён: {len(updates)} файлов")
        packs = load_catalog(root)
    library = OntologyLibrary(root=root)
    problems: list[str] = []
    triples_total = 0
    try:
        from rdflib import Graph
        from rdflib.util import guess_format
    except ImportError:  # pragma: no cover - rdflib входит в requirements
        print("ОШИБКА: rdflib недоступен")
        return 1
    for pack in packs:
        if not pack.url and pack.tier != "seed":
            problems.append(f"{pack.id}: расширенный пакет без URL")
        for field in ("title", "domain", "licence", "licence_url", "filename"):
            if not getattr(pack, field):
                problems.append(f"{pack.id}: пустое поле {field}")
        path = library.path_for(pack)
        if not path.is_file():
            if pack.tier == "seed":
                problems.append(f"{pack.id}: нет файла {path.name} в поставке")
            continue
        if not pack.sha256:
            problems.append(f"{pack.id}: sha256 не закреплён (fetch --write)")
        elif sha256_file(path) != pack.sha256:
            problems.append(f"{pack.id}: sha256 не совпадает с каталогом")
        graph = Graph()
        try:
            graph.parse(path, format=guess_format(str(path)) or "turtle")
        except Exception as error:  # noqa: BLE001 - битый файл и есть дефект
            problems.append(f"{pack.id}: не разбирается как RDF ({type(error).__name__})")
            continue
        count = len(graph)
        triples_total += count
        if count < 20:
            problems.append(f"{pack.id}: подозрительно мало триплетов ({count})")
    summary = catalog_summary(root)
    print(f"пакетов: {summary['packs']} (seed {summary['seed']}, extended {summary['extended']}), "
          f"файлов: {summary['available']}, триплетов в поставке: {triples_total}")
    if problems:
        for problem in problems[:20]:
            print(f"ОШИБКА: {problem}")
        print(f"ИТОГ: проблем {len(problems)}")
        return 1
    print("ИТОГ: библиотека онтологий согласована")
    return 0


def main(argv: list[str] | None = None) -> int:
    """Разбор аргументов и запуск команды."""
    parser = argparse.ArgumentParser(description="Библиотека онтологий UOEE")
    sub = parser.add_subparsers(dest="command", required=True)

    listing = sub.add_parser("list", help="каталог онтологий")
    listing.add_argument("--with-state", action="store_true", help="показать установку")
    listing.set_defaults(func=cmd_list)

    fetch = sub.add_parser("fetch", help="скачать онтологии")
    fetch.add_argument("--id", help="один пакет")
    fetch.add_argument("--tier", choices=("seed", "extended"), help="уровень поставки")
    fetch.add_argument("--force", action="store_true", help="перекачать")
    fetch.add_argument("--dry-run", action="store_true", help="не менять каталог")
    fetch.add_argument("--write", action="store_true", help="оставить seed-файлы в data/")
    fetch.set_defaults(func=cmd_fetch)

    bundle = sub.add_parser("bundle", help="архив расширенных онтологий из кэша")
    bundle.add_argument("--out", default="release/uoee-ontologies-extended.zip")
    bundle.set_defaults(func=cmd_bundle)

    verify = sub.add_parser("verify", help="проверить sha256 файлов")
    verify.add_argument("--tier", choices=("seed", "extended"))
    verify.add_argument("--require-seed", action="store_true", default=True)
    verify.set_defaults(func=cmd_verify)

    install = sub.add_parser("install", help="установить в хранилище")
    install.add_argument("--id", help="один пакет")
    install.add_argument("--tier", choices=("seed", "extended"))
    install.set_defaults(func=cmd_install)

    status = sub.add_parser("status", help="состояние каталога и установки")
    status.set_defaults(func=cmd_status)

    check = sub.add_parser("check", help="гейт согласованности библиотеки")
    check.add_argument("--repin", action="store_true",
                       help="пересчитать sha256/размер по файлам на диске")
    check.set_defaults(func=cmd_check)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())

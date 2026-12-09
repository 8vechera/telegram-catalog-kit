"""CLI: ``prepare | db-migrate [--dry-run] | db-test | push [--dry-run]`` (see ../README.md)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .paths import DEFAULT_IMPORT_DIR, ImportLayout


def _parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="tbilisi_import.py", description="Квартиры Тбилиси: _import → Supabase")
    p.add_argument("--import-dir", type=Path, default=DEFAULT_IMPORT_DIR, help="папка _import (по умолчанию apps/tbilisi/_import)")
    sub = p.add_subparsers(dest="cmd", required=True)
    prep = sub.add_parser("prepare", help="lots.json + translations.json → listings.json, sources.json, photos/")
    prep.add_argument("--force-photos", action="store_true", help="пересобрать webp, даже если они свежие")
    prep.add_argument("--no-resolve", action="store_true", help="не раскрывать короткие ссылки Google Maps по сети")
    mig = sub.add_parser("db-migrate", help="Supabase: применить supabase/migrations/*.sql")
    mig.add_argument("--dry-run", action="store_true", help="только показать (без секретов — офлайн-список)")
    sub.add_parser("db-test", help="Supabase: проверка доступа (RLS/права) в откатываемой транзакции")
    push = sub.add_parser("push", help="Supabase: фото в бакет + строки в базу (идемпотентно)")
    push.add_argument("--dry-run", action="store_true", help="без секретов: проверить, посчитать, записать _import/push.sql")
    push.add_argument("--archive-missing", action="store_true",
                      help="опубликованные импортом объявления, которых нет в пакете, → archived")
    push.add_argument("--workers", type=int, default=4, help="параллельных загрузок фото")
    return p


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure:
            reconfigure(encoding="utf-8", errors="replace")
    args = _parser().parse_args(argv)
    layout = ImportLayout(args.import_dir.resolve())
    from .prepare import PrepareError
    from .push import PushError
    from .supa import SupaError

    try:
        return _run(args, layout)
    except (PrepareError, PushError) as exc:
        print(f"Ошибка данных: {exc}", file=sys.stderr)
        return 2
    except SupaError as exc:  # text is already redacted (Supa.redact) and never contains secret values
        print(f"Supabase: {exc}", file=sys.stderr)
        return 3


def _run(args: argparse.Namespace, layout: ImportLayout) -> int:
    if args.cmd == "prepare":
        from .prepare import run_prepare

        s = run_prepare(layout, force_photos=args.force_photos, resolve_links=not args.no_resolve)
        print(f"prepare: объявлений {s['listings']}, фото {s['photos']} (готовых взято {s['photos_reused']}), "
              f"место точно {s['exact']} / примерно {s['approximate']} → {layout.listings.name}, "
              f"{layout.sources.name}, {layout.report.name}")
        for lid, notes in s["notes"].items():
            print(f"  #{lid}: {'; '.join(notes)}")
        return 0
    if args.cmd in ("db-migrate", "db-test"):
        from .db import run_access_test, run_migrate
        from .supa import Supa, SupaError

        if args.cmd == "db-migrate" and args.dry_run:
            try:
                supa = Supa.from_secrets()
            except SupaError as exc:
                print(f"(секретов нет: {exc})")
                supa = None
            run_migrate(supa, dry_run=True)
            return 0
        supa = Supa.from_secrets()
        print("Supabase: " + ", ".join(f"{k}={v}" for k, v in supa.describe().items()))
        if args.cmd == "db-migrate":
            run_migrate(supa)
        else:
            run_access_test(supa)
        return 0
    if args.cmd == "push":
        from .push import run_push

        run_push(layout, dry_run=args.dry_run, archive_missing=args.archive_missing, workers=args.workers)
        return 0
    return 1

"""CLI: ``python -X utf8 foxcars_import.py {whoami,inspect,fetch,frames,vin,parse,review,all,db-*,push,trim}``."""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

from .paths import DEFAULT_IMPORT_DIR, ImportLayout
from .supa import SupaError
from .tg import SetupError


def _parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="foxcars_import",
        description="Импорт лотов @FoxCars_katalog (Telegram только чтение) в apps/foxcars/_import/",
    )
    p.add_argument("--out", type=Path, default=DEFAULT_IMPORT_DIR, help="папка _import")
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("whoami", help="проверить сессию (имя/username)")

    def scan_args(sp: argparse.ArgumentParser) -> None:
        sp.add_argument("--limit", type=int, default=900, help="сколько последних сообщений смотреть")
        sp.add_argument("--max-scan", type=int, default=3000, help="предел поиска границы пакета")
        sp.add_argument("--gap-hours", type=float, default=6.0, help="пауза, разделяющая пакеты")

    scan_args(sub.add_parser("inspect", help="сводка по последним сообщениям и граница пакета"))

    def fetch_args(sp: argparse.ArgumentParser) -> None:
        scan_args(sp)
        sp.add_argument("--from", dest="from_post", type=int, help="первый пост (вручную)")
        sp.add_argument("--to", dest="to_post", type=int, help="последний пост (вручную)")

    fetch_args(sub.add_parser("fetch", help="выгрузить последний пакет"))

    def frames_args(sp: argparse.ArgumentParser) -> None:
        sp.add_argument("--workers", type=int, default=6)
        sp.add_argument("--force", action="store_true", help="пересчитать кадры даже если есть")
        sp.add_argument("--only", type=int, nargs="*", help="только эти post_id")

    frames_args(sub.add_parser("frames", help="кадры-фото из видео"))
    vin = sub.add_parser("vin", help="тип кузова по частичному VIN (NHTSA vPIC) -> vpic.json")
    vin.add_argument("--refresh", action="store_true", help="запросить заново, не глядя в кэш")
    sub.add_parser("parse", help="разбор постов -> cars.json + parse_report.md")
    def review_args(sp: argparse.ArgumentParser) -> None:
        sp.add_argument("--sample", "--count", dest="sample", type=int, default=20,
                        help="сколько лотов показать (стратифицировано по маркам и флагам)")
        sp.add_argument("--seed", type=int, default=1, help="зерно выборки (повторяемость)")

    review_args(sub.add_parser("review", help="review.html: выборка лотов для ручной сверки"))
    mig = sub.add_parser("db-migrate", help="Supabase: применить supabase/migrations/*.sql")
    mig.add_argument("--dry-run", action="store_true", help="только показать, что применится")
    sub.add_parser("db-test", help="Supabase: проверка доступа (RLS/права) в откатываемой транзакции")
    push = sub.add_parser("push", help="Supabase: фото в бакет + лоты в базу (только будущие аукционы)")
    push.add_argument("--from-date", help="аукционы с этой даты (YYYY-MM-DD), по умолчанию сегодня")
    push.add_argument("--prune", action="store_true", help="удалить из базы и бакета лоты с аукционом раньше даты")
    push.add_argument("--workers", type=int, default=8, help="параллельных загрузок фото")
    push.add_argument("--limit", type=int, help="не больше N лотов (проба)")
    push.add_argument("--dry-run", action="store_true", help="только посчитать")
    trim = sub.add_parser("trim", help="Supabase: урезать демо до N лотов × M фото (портфолио)")
    trim.add_argument("--keep", type=int, default=50, help="сколько лотов оставить")
    trim.add_argument("--photos", type=int, default=4, help="сколько первых фото оставить у лота")
    trim.add_argument("--per-make", type=int, default=3, help="не больше N лотов одной марки (разнообразие)")
    trim.add_argument("--dry-run", action="store_true", help="только показать, что удалится")
    a = sub.add_parser("all", help="whoami -> fetch -> frames -> vin -> parse -> review")
    fetch_args(a)
    frames_args(a)
    review_args(a)
    return p


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure:
            reconfigure(encoding="utf-8", errors="replace")
    args = _parser().parse_args(argv)
    layout = ImportLayout(args.out.resolve())
    try:
        return _run(args, layout)
    except SetupError as exc:
        print(f"Ошибка настройки: {exc}", file=sys.stderr)
        return 2
    except SupaError as exc:  # текст уже без секретов (Supa.redact)
        print(f"Supabase: {exc}", file=sys.stderr)
        return 3


def _run(args: argparse.Namespace, layout: ImportLayout) -> int:
    cmd = args.cmd
    if cmd in ("whoami", "all"):
        from .fetch import whoami

        asyncio.run(whoami())
    if cmd == "inspect":
        from .fetch import inspect

        asyncio.run(inspect(limit=args.limit, max_scan=args.max_scan, gap_hours=args.gap_hours))
    if cmd in ("fetch", "all"):
        from .fetch import fetch

        asyncio.run(
            fetch(
                layout,
                limit=args.limit,
                max_scan=args.max_scan,
                gap_hours=args.gap_hours,
                from_post=args.from_post,
                to_post=args.to_post,
            )
        )
    if cmd in ("frames", "all"):
        from .frames import run_frames

        run_frames(layout, workers=args.workers, force=args.force, only=args.only)
    if cmd in ("vin", "all"):
        from .vpic import run_vin

        run_vin(layout, refresh=getattr(args, "refresh", False))
    if cmd in ("parse", "all"):
        from .build import run_parse

        run_parse(layout)
    if cmd in ("review", "all"):
        from .review import run_review

        run_review(layout, sample=args.sample, seed=args.seed)
    if cmd in ("db-migrate", "db-test"):
        from .db import run_access_test, run_migrate
        from .supa import Supa

        supa = Supa.from_secrets()
        if cmd == "db-migrate":
            run_migrate(supa, dry_run=args.dry_run)
        else:
            run_access_test(supa)
    if cmd == "push":
        from .push import run_push

        run_push(layout, from_date=args.from_date, do_prune=args.prune, workers=args.workers,
                 dry_run=args.dry_run, limit=args.limit)
    if cmd == "trim":
        from .trim import run_trim

        run_trim(layout, keep=args.keep, photos=args.photos, per_make=args.per_make, dry_run=args.dry_run)
    return 0

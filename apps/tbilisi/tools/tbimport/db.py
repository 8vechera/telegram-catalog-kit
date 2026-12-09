"""Supabase schema: apply ``apps/tbilisi/supabase/migrations/*.sql`` and run the access test.

Applied versions are recorded in ``supabase_migrations.schema_migrations`` (the table the Supabase CLI uses), so
``supabase db push`` later sees them as done. Each migration runs in its own transaction. ``--dry-run`` never
writes: with secrets it reads which versions are applied, without them it lists every migration offline.
"""

from __future__ import annotations

import re
from pathlib import Path

from .paths import APP_DIR
from .supa import Supa, SupaError

SUPABASE_DIR = APP_DIR / "supabase"
MIGRATIONS_DIR = SUPABASE_DIR / "migrations"
ACCESS_TEST = SUPABASE_DIR / "tests" / "access.sql"
NAME_RE = re.compile(r"^(\d{14})_([a-z0-9_]+)\.sql$")

TRACKING = """
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key, statements text[], name text
);
"""
APPLIED = """
select case when to_regclass('supabase_migrations.schema_migrations') is null then ''
            else (select coalesce(string_agg(version, ' '), '') from supabase_migrations.schema_migrations) end;
"""


def migrations(directory: Path = MIGRATIONS_DIR) -> list[tuple[str, str, Path]]:
    out = []
    for p in sorted(directory.glob("*.sql")):
        m = NAME_RE.match(p.name)
        if not m:
            raise SupaError(f"имя миграции не по шаблону <14 цифр>_<имя>.sql: {p.name}")
        out.append((m.group(1), m.group(2), p))
    versions = [v for v, _, _ in out]
    if len(set(versions)) != len(versions):
        raise SupaError("две миграции с одной версией")
    return out


def _sql_path(p: Path) -> str:
    return "'" + p.resolve().as_posix().replace("'", "''") + "'"


def migration_script(version: str, name: str, path: Path) -> str:
    return (
        "\\set ON_ERROR_STOP on\n"
        "begin;\n"
        f"\\i {_sql_path(path)}\n"
        "insert into supabase_migrations.schema_migrations (version, name, statements) "
        f"values ('{version}', '{name}', '{{}}');\n"
        "commit;\n"
    )


def run_migrate(supa: Supa | None, *, dry_run: bool = False) -> list[str]:
    all_migrations = migrations()
    if supa is None:
        if not dry_run:
            raise SupaError("нужны секреты Supabase")
        print(f"db-migrate --dry-run (без секретов, офлайн): миграций в репо {len(all_migrations)}, "
              "что уже применено — неизвестно; ничего не применяю")
        for _, _, path in all_migrations:
            print(f"  {path.name}")
        return [v for v, _, _ in all_migrations]
    if dry_run:
        done = set(supa.psql("-t", "-A", sql=APPLIED).split())
    else:
        supa.psql(sql=TRACKING)
        done = set(supa.psql("-t", "-A", "-c", "select version from supabase_migrations.schema_migrations").split())
    pending = [(v, n, p) for v, n, p in all_migrations if v not in done]
    print(f"db-migrate: применено {len(done)}, новых {len(pending)}" + (" (dry-run, ничего не меняю)" if dry_run else ""))
    for version, name, path in pending:
        print(f"  {'(dry-run) ' if dry_run else ''}{path.name}")
        if not dry_run:
            supa.psql(sql=migration_script(version, name, path))
    return [v for v, _, _ in pending]


def run_access_test(supa: Supa) -> list[str]:
    out = supa.psql("-f", str(ACCESS_TEST))
    notices = [line.split("NOTICE:", 1)[1].strip() for line in out.splitlines() if "NOTICE:" in line]
    for n in notices:
        print(f"  {n}")
    print(f"db-test: проверок пройдено {len(notices)}, транзакция откачена")
    return notices

"""Supabase schema: apply ``apps/foxcars/supabase/migrations/*.sql`` and run the access test.

Applied versions are recorded in ``supabase_migrations.schema_migrations`` (the same table the Supabase CLI
uses), so ``supabase db push`` later sees them as done. Each migration runs in its own transaction.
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


def migrations() -> list[tuple[str, str, Path]]:
    out = []
    for p in sorted(MIGRATIONS_DIR.glob("*.sql")):
        m = NAME_RE.match(p.name)
        if not m:
            raise SupaError(f"имя миграции не по шаблону <14 цифр>_<имя>.sql: {p.name}")
        out.append((m.group(1), m.group(2), p))
    return out


def _sql_path(p: Path) -> str:
    return "'" + p.resolve().as_posix().replace("'", "''") + "'"


def run_migrate(supa: Supa, *, dry_run: bool = False) -> list[str]:
    supa.psql(sql=TRACKING)
    done = set(supa.psql("-t", "-A", "-c", "select version from supabase_migrations.schema_migrations").split())
    pending = [(v, n, p) for v, n, p in migrations() if v not in done]
    print(f"db-migrate: применено {len(done)}, новых {len(pending)}")
    for version, name, path in pending:
        print(f"  {'(dry-run) ' if dry_run else ''}{path.name}")
        if dry_run:
            continue
        script = (
            "\\set ON_ERROR_STOP on\n"
            "begin;\n"
            f"\\i {_sql_path(path)}\n"
            "insert into supabase_migrations.schema_migrations (version, name, statements) "
            f"values ('{version}', '{name}', '{{}}');\n"
            "commit;\n"
        )
        supa.psql(sql=script)
    return [v for v, _, _ in pending]


def run_access_test(supa: Supa) -> str:
    out = supa.psql("-f", str(ACCESS_TEST))
    notices = [line.split("NOTICE:", 1)[1].strip() for line in out.splitlines() if "NOTICE:" in line]
    for n in notices:
        print(f"  {n}")
    print(f"db-test: проверок пройдено {len(notices)}, транзакция откачена")
    return out

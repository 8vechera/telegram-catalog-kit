"""Migrations, push SQL, dry-runs and CLI errors — all offline (no secrets, no database)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from tbimport import cli
from tbimport.db import MIGRATIONS_DIR, NAME_RE, migrations, run_migrate
from tbimport.paths import ImportLayout, read_json
from tbimport.prepare import run_prepare
from tbimport.push import UPSERT_COLUMNS, build_push_sql, load_batch, local_objects
from tbimport.schema import LISTING_COLUMNS, PHOTOS_EMBED, SOURCE_COLUMNS

OFFLINE = {"fetch": lambda _url: pytest.fail("network must not be used")}


@pytest.fixture
def no_secrets(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    missing = tmp_path / "no-such-secrets.env"
    monkeypatch.setenv("TBILISI_SECRETS", str(missing))
    return missing


def test_migration_files_are_named_and_ordered() -> None:
    found = migrations()
    assert len(found) >= 2 and all(NAME_RE.match(p.name) for _, _, p in found)
    assert [v for v, _, _ in found] == sorted(v for v, _, _ in found)


def _migration_sql() -> str:
    return "\n".join(p.read_text(encoding="utf-8") for p in sorted(MIGRATIONS_DIR.glob("*.sql")))


def test_anon_column_grant_is_exactly_the_frontend_select_plus_status() -> None:
    m = re.search(r"grant select \((.*?)\) on public\.listings to anon, authenticated", _migration_sql(), re.S)
    assert m, "column grant not found"
    granted = {c.strip() for c in m.group(1).split(",")}
    assert granted == set(LISTING_COLUMNS) | {"status"}
    assert not granted & set(SOURCE_COLUMNS)


def test_every_frontend_column_exists_in_the_table() -> None:
    body = re.search(r"create table public\.listings \((.*?)\n\);", _migration_sql(), re.S).group(1)
    types = r"(?:text|integer|smallint|numeric|double precision|jsonb|boolean|timestamptz)"
    table_cols = set(re.findall(rf"^  ([a-z_0-9]+)\s+{types}\b", body, re.M))
    assert set(LISTING_COLUMNS) | set(SOURCE_COLUMNS) | {"status", "created_at", "updated_at"} <= table_cols


def test_rls_is_enabled_for_every_table() -> None:
    sql = _migration_sql()
    tables = set(re.findall(r"create table public\.(\w+)", sql))
    assert tables == {"districts", "listings", "listing_photos", "fx_rates", "tbilisi_leads"}
    for t in tables:
        assert f"alter table public.{t} enable row level security;" in sql


def test_fx_seed_is_a_real_looking_rate() -> None:
    m = re.search(r"insert into public\.fx_rates .*?values \('(\d{4}-\d{2}-\d{2})', ([\d.]+), 'nbg'", _migration_sql(), re.S)
    assert m and m.group(1) == "2026-12-07" and 2.0 < float(m.group(2)) < 3.5


def test_db_migrate_dry_run_works_without_secrets(no_secrets: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(["db-migrate", "--dry-run"]) == 0
    out = capsys.readouterr().out
    assert "офлайн" in out and "_listings.sql" in out and "_reference_data.sql" in out


def test_real_commands_fail_clearly_without_secrets(no_secrets: Path, tmp_path: Path,
                                                    capsys: pytest.CaptureFixture[str]) -> None:
    for argv in (["db-migrate"], ["db-test"]):
        assert cli.main(argv) == 3
        err = capsys.readouterr().err
        assert "нет файла секретов" in err and "Traceback" not in err
    with pytest.raises(Exception):
        run_migrate(None, dry_run=False)


def test_push_dry_run_without_secrets(import_dir: ImportLayout, no_secrets: Path,
                                      capsys: pytest.CaptureFixture[str]) -> None:
    run_prepare(import_dir, **OFFLINE)
    assert cli.main(["--import-dir", str(import_dir.root), "push", "--dry-run"]) == 0
    out = capsys.readouterr().out
    assert "dry-run" in out and "объявлений 1" in out
    assert import_dir.push_sql.is_file()
    # the real push needs secrets → clear error, nothing uploaded
    assert cli.main(["--import-dir", str(import_dir.root), "push"]) == 3
    assert "нет файла секретов" in capsys.readouterr().err


def test_push_without_prepare_is_a_data_error(tmp_path: Path, no_secrets: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(["--import-dir", str(tmp_path), "push", "--dry-run"]) == 2
    assert "сначала prepare" in capsys.readouterr().err


def test_push_sql_shape(import_dir: ImportLayout) -> None:
    run_prepare(import_dir, **OFFLINE)
    listings, sources = load_batch(import_dir)
    sql = build_push_sql(listings, sources)
    assert sql.startswith("\\set ON_ERROR_STOP on\nbegin;") and sql.rstrip().endswith("commit;")
    assert "insert into public.listings as t (id, status, " in sql
    assert "select id, 'published', " in sql  # status only on insert…
    set_clause = re.search(r"set \((.*?)\) = \(", sql).group(1)
    assert "status" not in set_clause.split(", ")  # …never on update
    assert set_clause.split(", ") == list(UPSERT_COLUMNS)
    assert "is distinct from" in sql and "delete from public.listing_photos" in sql
    assert "update public.listings set status = 'archived'" not in sql
    assert "update public.listings set status = 'archived'" in build_push_sql(listings, sources, archive_missing=True)
    assert "into scratch.listings" in build_push_sql(listings, sources, schema="scratch")
    tags = set(re.findall(r"\$tb[0-9a-f]{8}\$", sql))
    assert len(tags) == 2 and all(sql.count(t) == 2 for t in tags)


def test_dollar_tag_never_collides() -> None:
    from tbimport.push import _dollar

    for _ in range(50):
        payload = "x $tbdeadbeef$ y"
        assert _dollar(payload) not in payload


def test_load_batch_rejects_tampered_rows(import_dir: ImportLayout) -> None:
    import json

    run_prepare(import_dir, **OFFLINE)
    doc = read_json(import_dir.listings)
    doc["listings"][0]["lat"], doc["listings"][0]["lng"] = 44.7, 41.7  # swapped
    import_dir.listings.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(Exception, match="outside Georgia"):
        load_batch(import_dir)


def test_local_objects_needs_both_sizes(import_dir: ImportLayout) -> None:
    run_prepare(import_dir, **OFFLINE)
    listings, _ = load_batch(import_dir)
    objects = local_objects(import_dir, listings)
    assert sorted(objects) == ["901/01-1080.webp", "901/01-400.webp", "901/02-1080.webp", "901/02-400.webp"]
    import_dir.photo_file("901/02", 1080).unlink()
    with pytest.raises(Exception, match="нет файла"):
        local_objects(import_dir, listings)


def test_photo_rows_reference_their_listing(import_dir: ImportLayout) -> None:
    run_prepare(import_dir, **OFFLINE)
    for row in read_json(import_dir.listings)["listings"]:
        assert all(p["path"].startswith(f"{row['id']}/") for p in row[PHOTOS_EMBED])

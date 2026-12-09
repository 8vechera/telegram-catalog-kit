"""Secrets handling (invented values only): clear errors, new key model, nothing secret in messages."""

from __future__ import annotations

from pathlib import Path

import pytest

from tbimport.supa import Supa, SupaError, load_env_file

FAKE = {
    "SUPABASE_URL": "https://abcdefghijklmnop.supabase.co",
    "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_FAKEpublishable123",
    "SUPABASE_SECRET_KEY": "sb_secret_FAKE-only",
    "SUPABASE_DB_URL": "postgresql://postgres.abcdefghijklmnop:p%40ss%2Fw0rd@aws-1-eu-central-1.pooler.supabase.com:5432/postgres",
}


def write_env(path: Path, values: dict[str, str]) -> Path:
    path.write_text("# test\n" + "".join(f'{k}="{v}"\n' for k, v in values.items()), encoding="utf-8")
    return path


def test_missing_file_is_a_clear_error(tmp_path: Path) -> None:
    with pytest.raises(SupaError, match="нет файла секретов"):
        Supa.from_secrets(tmp_path / "nope.env")


def test_empty_template_lists_the_keys(tmp_path: Path) -> None:
    p = write_env(tmp_path / "t.env", {k: "" for k in FAKE})
    with pytest.raises(SupaError) as exc:
        Supa.from_secrets(p)
    assert all(k in str(exc.value) for k in FAKE)


def test_placeholder_password_template(tmp_path: Path) -> None:
    p = write_env(tmp_path / "t.env", {**FAKE, "SUPABASE_DB_URL": "postgresql://postgres.x:[YOUR-PASSWORD]@h:5432/postgres"})
    with pytest.raises(SupaError, match="SUPABASE_DB_URL"):
        Supa.from_secrets(p)


@pytest.mark.parametrize("key,value", [
    ("SUPABASE_PUBLISHABLE_KEY", "eyJhbGciOiJIUzI1NiJ9.legacy.anon"),
    ("SUPABASE_SECRET_KEY", "eyJhbGciOiJIUzI1NiJ9.legacy.service"),
])
def test_legacy_keys_are_refused(tmp_path: Path, key: str, value: str) -> None:
    with pytest.raises(SupaError, match="новом формате") as exc:
        Supa.from_secrets(write_env(tmp_path / "t.env", {**FAKE, key: value}))
    assert value not in str(exc.value)


def test_redact_and_describe_never_show_values(tmp_path: Path) -> None:
    supa = Supa.from_secrets(write_env(tmp_path / "t.env", FAKE))
    leaky = f"boom {FAKE['SUPABASE_SECRET_KEY']} {FAKE['SUPABASE_PUBLISHABLE_KEY']} p@ss/w0rd p%40ss%2Fw0rd {FAKE['SUPABASE_DB_URL']}"
    red = supa.redact(leaky)
    for secret in ("sb_secret_FAKE", "sb_publishable_FAKE", "p@ss/w0rd", "p%40ss%2Fw0rd"):
        assert secret not in red
    desc = " ".join(supa.describe().values())
    assert "FAKE" not in desc and "w0rd" not in desc
    assert supa.describe()["db_host"] == "pooler"


def test_password_goes_to_env_not_argv(tmp_path: Path) -> None:
    supa = Supa.from_secrets(write_env(tmp_path / "t.env", FAKE))
    env = supa.pg_env()
    assert env["PGPASSWORD"] == "p@ss/w0rd" and env["PGUSER"] == "postgres.abcdefghijklmnop"
    assert env["PGSSLMODE"] == "require" and env["PGCLIENTENCODING"] == "UTF8"


def test_psql_refuses_non_ascii_args(tmp_path: Path) -> None:
    supa = Supa.from_secrets(write_env(tmp_path / "t.env", FAKE))
    with pytest.raises(SupaError, match="не-ASCII"):
        supa.psql("-c", "select 'тест'")


def test_env_file_parsing(tmp_path: Path) -> None:
    p = tmp_path / "e.env"
    p.write_text("﻿# c\nA=1\nB = 'two'\n\nC=\"x=y\"\nnot a line\n", encoding="utf-8")
    assert load_env_file(p) == {"A": "1", "B": "two", "C": "x=y"}

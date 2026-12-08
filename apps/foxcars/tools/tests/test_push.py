"""cars.json → Supabase rows, lot selection, secrets hygiene, migration naming (offline, invented data)."""

from __future__ import annotations

from pathlib import Path

import pytest

from fcimport.db import NAME_RE, migrations
from fcimport.push import car_row, local_objects, photo_path, photo_rows, select_cars
from fcimport.paths import ImportLayout
from fcimport.supa import Supa, SupaError, load_env_file


def make_car(post_id: int, auction: str | None, photos: int = 2) -> dict:
    return {
        "id": f"fc-{post_id}",
        "source": {"post_id": post_id, "date": "2026-11-29T00:00:00Z", "edit_date": None,
                   "url": f"https://t.me/FoxCars_katalog/{post_id}"},
        "title": "2021 TOYOTA RAV4 LE", "year": 2021, "make": "TOYOTA", "model": "RAV4", "trim": "LE",
        "body": ["crossover"], "price_usd": 9900, "mileage_mi": 41200, "mileage_actual": True, "engine_l": 2.5,
        "turbo": False, "power_hp": 203, "fuel": "gasoline", "transmission": "automatic", "drive": "awd",
        "run_drive": "runs_drives", "run_drive_text": "заводится", "keys": True, "airbags_deployed": False,
        "damage": ["передняя часть"], "title_type": "SALVAGE", "title_state": "Texas", "title_note": None,
        "seller": "страховая", "state": "Техас", "state_code": "TX", "auction_date": auction,
        "vin_masked": "2T3ABCDE1MW******",
        "media": {"video": None, "photos": [
            {"position": i, "src": f"photos/{post_id}/{i + 1:02d}", "w": 1080, "h": 810} for i in range(photos)]},
        "flags": [], "raw_text": "текст",
    }


def test_photo_path_and_rows() -> None:
    assert photo_path("photos/29167/01") == "29167/01"
    car = make_car(7, "2026-12-03")
    assert photo_rows(car) == [
        {"car_id": "fc-7", "position": 0, "path": "7/01", "w": 1080, "h": 810},
        {"car_id": "fc-7", "position": 1, "path": "7/02", "w": 1080, "h": 810},
    ]


def test_car_row_flattens_source_and_drops_media() -> None:
    row = car_row(make_car(7, "2026-12-03"))
    assert row["id"] == "fc-7" and row["status"] == "published"
    assert (row["source_post_id"], row["source_url"]) == (7, "https://t.me/FoxCars_katalog/7")
    assert row["body"] == ["crossover"] and row["auction_date"] == "2026-12-03"
    assert "media" not in row and "source" not in row


def test_select_cars_future_auctions_with_photos() -> None:
    cars = [make_car(1, "2026-12-01"), make_car(2, "2026-12-02"), make_car(3, None), make_car(4, "2026-12-05", 0),
            make_car(5, "2026-12-04")]
    assert [c["id"] for c in select_cars(cars, "2026-12-02")] == ["fc-5", "fc-2"]
    assert [c["id"] for c in select_cars(cars, "2026-12-02", limit=1)] == ["fc-5"]


def test_local_objects_needs_both_sizes(tmp_path: Path) -> None:
    layout = ImportLayout(tmp_path)
    car = make_car(7, "2026-12-03", photos=1)
    (tmp_path / "photos" / "7").mkdir(parents=True)
    (tmp_path / "photos" / "7" / "01-400.webp").write_bytes(b"x")
    with pytest.raises(SupaError):
        local_objects(layout, [car])
    (tmp_path / "photos" / "7" / "01-1080.webp").write_bytes(b"xy")
    assert sorted(local_objects(layout, [car])) == ["7/01-1080.webp", "7/01-400.webp"]


def test_secrets_never_leak(tmp_path: Path) -> None:
    env = tmp_path / "foxcars.env"
    env.write_text(
        "# комментарий\nSUPABASE_URL=https://abc.supabase.co\nSUPABASE_PUBLISHABLE_KEY=sb_publishable_PUB\n"
        "SUPABASE_SECRET_KEY='sb_secret_SEC'\n"
        "SUPABASE_DB_URL=postgresql://postgres.abc:p%40ss@aws-0-eu-central-1.pooler.supabase.com:5432/postgres\n",
        encoding="utf-8",
    )
    assert load_env_file(env)["SUPABASE_SECRET_KEY"] == "sb_secret_SEC"
    s = Supa.from_secrets(env)
    leaked = s.redact("x sb_secret_SEC y p@ss z p%40ss postgresql://postgres.abc:p%40ss@h")
    assert "sb_secret_SEC" not in leaked and "p@ss" not in leaked and "p%40ss" not in leaked
    env_vars = s.pg_env()
    assert env_vars["PGPASSWORD"] == "p@ss" and env_vars["PGUSER"] == "postgres.abc"
    assert env_vars["PGHOST"].endswith("pooler.supabase.com") and env_vars["PGSSLMODE"] == "require"
    assert all("SEC" not in v for v in s.describe().values())


def test_secrets_missing_values(tmp_path: Path) -> None:
    env = tmp_path / "foxcars.env"
    env.write_text("SUPABASE_URL=https://abc.supabase.co\nSUPABASE_SECRET_KEY=\n", encoding="utf-8")
    with pytest.raises(SupaError, match="не заполнено"):
        Supa.from_secrets(env)


def test_migrations_named_and_ordered() -> None:
    found = migrations()
    assert found, "нет миграций"
    assert [v for v, _, _ in found] == sorted(v for v, _, _ in found)
    assert all(NAME_RE.match(p.name) for _, _, p in found)

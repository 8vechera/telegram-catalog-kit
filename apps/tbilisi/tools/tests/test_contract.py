"""DATA-CONTRACT.md (what the frontend's zod schema is written from) == the code that writes the data."""

from __future__ import annotations

import re

from tbimport.districts import DISTRICTS
from tbimport.paths import APP_DIR
from tbimport.schema import (
    DEAL_TYPES, DISTRICT_COLUMNS, DISTRICT_SELECT, FX_COLUMNS, FX_SELECT, LISTING_COLUMNS, LISTING_SELECT,
    PHOTO_COLUMNS, PRECISIONS, RENOVATIONS,
)

CONTRACT = (APP_DIR / "DATA-CONTRACT.md").read_text(encoding="utf-8")


def test_select_strings_are_quoted_verbatim() -> None:
    assert f"select={LISTING_SELECT}&status=eq.published&order=listed_at.desc,id.desc&listing_photos.order=position.asc" in CONTRACT
    assert f"districts?select={DISTRICT_SELECT}&order=sort_order.asc,slug.asc" in CONTRACT
    assert f"fx_rates?select={FX_SELECT}&order=rate_date.desc&limit=1" in CONTRACT


def test_every_field_and_enum_value_is_documented() -> None:
    table_fields = set(re.findall(r"^\| `([a-z_0-9]+)`", CONTRACT, re.M))
    table_fields |= {f for pair in re.findall(r"^\| `([a-z_]+)`, `([a-z_]+)`", CONTRACT, re.M) for f in pair}
    for col in (*LISTING_COLUMNS, "listing_photos", *PHOTO_COLUMNS, *DISTRICT_COLUMNS, *FX_COLUMNS):
        assert col in table_fields, col
    for value in (*DEAL_TYPES, *PRECISIONS, *RENOVATIONS):
        assert f'"{value}"' in CONTRACT or f"'{value}'" in CONTRACT, value
    ts = re.search(r"interface ListingRow \{(.*?)\n\}", CONTRACT, re.S).group(1)
    assert re.findall(r"^\s+([a-z_0-9]+):", ts, re.M) == [*LISTING_COLUMNS, "listing_photos"]


def test_photo_url_pattern_and_bucket() -> None:
    assert "{URL}/storage/v1/object/public/listing-photos/{path}-400.webp" in CONTRACT
    assert "{URL}/storage/v1/object/public/listing-photos/{path}-1080.webp" in CONTRACT


def test_district_count_and_seed_rate_match() -> None:
    assert f"Сейчас {len(DISTRICTS)} строк" in CONTRACT
    assert "2026-12-07 → 2.5902" in CONTRACT

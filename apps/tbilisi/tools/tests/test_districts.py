"""District aliases, and districts.py == the seed migration (they must never drift)."""

from __future__ import annotations

import json
import re

import pytest

from tbimport.db import MIGRATIONS_DIR
from tbimport.districts import BY_SLUG, DISTRICTS, UnknownDistrict, alias_key, district_rows, resolve_district
from tbimport.schema import validate_district


def test_channel_hashtags_map_to_slugs() -> None:
    assert resolve_district("РайоныВажаПшавела").slug == "vazha-pshavela"
    assert resolve_district(None, "Районы Важа-Пшавела").slug == "vazha-pshavela"
    assert resolve_district("#Санзона").slug == "sanzona"
    assert resolve_district("Сабуртало").slug == "saburtalo"
    assert resolve_district("Mtatsminda").slug == "mtatsminda"
    assert resolve_district("დიდუბე").slug == "didube"
    assert resolve_district("Неизвестно", "Ваке").slug == "vake"  # first known candidate wins


def test_unknown_district_is_an_error() -> None:
    with pytest.raises(UnknownDistrict):
        resolve_district("Атлантида", None)


def test_alias_key() -> None:
    assert alias_key("#Районы Важа-Пшавела") == alias_key("РайоныВажаПшавела") == "районыважапшавела"
    assert alias_key("Зелёный") == "зеленый"


def test_georgian_names() -> None:
    expected = {"saburtalo": "საბურთალო", "didube": "დიდუბე", "mtatsminda": "მთაწმინდა",
                "vazha-pshavela": "ვაჟა-ფშაველა", "sanzona": "სანზონა", "vake": "ვაკე"}
    assert {s: BY_SLUG[s].ka for s in expected} == expected


def test_rows_are_valid_and_parents_exist() -> None:
    rows = district_rows()
    assert [r["sort_order"] for r in rows] == sorted(r["sort_order"] for r in rows)
    for r in rows:
        assert validate_district(r) == []
        assert r["parent_slug"] is None or r["parent_slug"] in BY_SLUG


def _seed_rows() -> dict[str, tuple]:
    sql = next(MIGRATIONS_DIR.glob("*_reference_data.sql")).read_text(encoding="utf-8")
    rx = re.compile(r"\('([a-z-]+)',\s*(null|'[a-z-]+'),\s*'(\{.*?\})',\s*([\d.]+),\s*([\d.]+),\s*(\d+)\)")
    out = {}
    for slug, parent, name, lat, lng, sort in rx.findall(sql):
        out[slug] = (None if parent == "null" else parent.strip("'"), json.loads(name), float(lat), float(lng), int(sort))
    return out


def test_python_list_equals_seed_migration() -> None:
    seed = _seed_rows()
    assert len(seed) == len(DISTRICTS)
    for d in DISTRICTS:
        assert seed[d.slug] == (d.parent_slug, {"ru": d.ru, "en": d.en, "ka": d.ka}, d.lat, d.lng, d.sort_order), d.slug

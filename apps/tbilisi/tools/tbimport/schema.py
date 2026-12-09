"""Row shapes and checks — the Python mirror of ``supabase/migrations`` and ``DATA-CONTRACT.md``.

``prepare`` refuses rows the database would refuse, so a bad row is caught offline, before ``push``.
Tests keep these tuples in sync with the migration grants and with DATA-CONTRACT.md.
"""

from __future__ import annotations

import math
import re
from typing import Any

LANGS = ("ru", "en", "ka")
STATUSES = ("draft", "published", "rented", "archived")
DEAL_TYPES = ("long_term_rent", "daily_rent", "sale")
PRECISIONS = ("exact", "approximate")
RENOVATIONS = ("new", "old", "needs_repair", "white_frame", "black_frame", "green_frame")

#: Columns the frontend reads (= the anon column grant minus ``status``), in contract order.
LISTING_COLUMNS = (
    "id", "deal_type", "price_usd", "bedrooms", "area_m2", "floor", "floors_total", "district", "address",
    "lat", "lng", "location_precision", "location_radius_m", "renovation", "new_building", "pets_allowed",
    "parking", "min_term_months", "commission_pct", "description", "listed_at",
)
PHOTO_COLUMNS = ("position", "path", "w", "h")
PHOTOS_EMBED = "listing_photos"
#: PostgREST ``select=`` for the catalogue (also written into listings.json).
LISTING_SELECT = ",".join(LISTING_COLUMNS) + f",{PHOTOS_EMBED}({','.join(PHOTO_COLUMNS)})"
#: Private columns: written by ``push``, no anon grant.
SOURCE_COLUMNS = ("source_post_id", "source_date", "source_url")
DISTRICT_COLUMNS = ("slug", "parent_slug", "name", "lat", "lng", "sort_order")
DISTRICT_SELECT = ",".join(DISTRICT_COLUMNS)
FX_COLUMNS = ("rate_date", "usd_gel")
FX_SELECT = ",".join(FX_COLUMNS)

PHOTO_SIZES = (400, 1080)
PHOTO_PATH_RE = re.compile(r"^[0-9]+/[0-9]{2}$")
SLUG_RE = re.compile(r"^[a-z]+(-[a-z]+)*$")
SOURCE_URL_RE = re.compile(r"^https://t\.me/[A-Za-z0-9_]+/[0-9]+$")
ISO_TS_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$")

# Georgia bounding box: catches swapped lat/lng (same CHECK as in the migration)
LAT_RANGE = (41.0, 43.6)
LNG_RANGE = (39.9, 46.8)
RADIUS_RANGE = (50, 5000)


def i18n_ok(v: Any, required: tuple[str, ...] | list[str] = LANGS) -> bool:
    """Same rule as SQL ``public.i18n_ok``: object, keys ⊆ ru/en/ka, non-empty strings ≤ 4000, required present."""
    if not isinstance(v, dict) or not all(k in v for k in required):
        return False
    return all(k in LANGS and isinstance(s, str) and s.strip() and len(s) <= 4000 for k, s in v.items())


def _int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _num(v: Any) -> bool:
    return (isinstance(v, (int, float)) and not isinstance(v, bool)) and math.isfinite(v)


def _opt_bool(v: Any) -> bool:
    return v is None or isinstance(v, bool)


def in_georgia(lat: Any, lng: Any) -> bool:
    return _num(lat) and _num(lng) and LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LNG_RANGE[0] <= lng <= LNG_RANGE[1]


def validate_listing(row: dict[str, Any], district_slugs: set[str] | frozenset[str]) -> list[str]:
    """Problems of one frontend row (published listing). Empty list = the DB will accept it."""
    p: list[str] = []
    expected = set(LISTING_COLUMNS) | {PHOTOS_EMBED}
    if set(row) != expected:
        p.append(f"keys differ from the contract: extra {sorted(set(row) - expected)}, missing {sorted(expected - set(row))}")
        return p
    if not (_int(row["id"]) and row["id"] > 0):
        p.append("id must be a positive integer")
    if row["deal_type"] not in DEAL_TYPES:
        p.append(f"deal_type {row['deal_type']!r}")
    if not (_int(row["price_usd"]) and row["price_usd"] > 0):
        p.append("price_usd must be a positive integer")
    if not (_int(row["bedrooms"]) and 0 <= row["bedrooms"] <= 20):
        p.append("bedrooms must be 0..20")
    if row["area_m2"] is not None and not (_num(row["area_m2"]) and 0 < row["area_m2"] < 100000):
        p.append("area_m2 must be > 0")
    if row["floor"] is not None and not (_int(row["floor"]) and -3 <= row["floor"] <= 100):
        p.append("floor must be -3..100")
    if row["floors_total"] is not None and not (_int(row["floors_total"]) and 1 <= row["floors_total"] <= 100):
        p.append("floors_total must be 1..100")
    if _int(row["floor"]) and _int(row["floors_total"]) and row["floor"] > row["floors_total"]:
        p.append("floor > floors_total")
    if row["district"] not in district_slugs:
        p.append(f"unknown district {row['district']!r}")
    for key in ("address", "description"):
        if not i18n_ok(row[key]):
            p.append(f"{key} must have non-empty ru/en/ka")
    if not in_georgia(row["lat"], row["lng"]):
        p.append(f"lat/lng outside Georgia: {row['lat']}, {row['lng']}")
    prec, radius = row["location_precision"], row["location_radius_m"]
    if prec == "exact":
        if radius is not None:
            p.append("exact location must not have a radius")
    elif prec == "approximate":
        if not (_int(radius) and RADIUS_RANGE[0] <= radius <= RADIUS_RANGE[1]):
            p.append(f"approximate location needs location_radius_m {RADIUS_RANGE[0]}..{RADIUS_RANGE[1]}")
    else:
        p.append(f"location_precision {prec!r}")
    if row["renovation"] is not None and row["renovation"] not in RENOVATIONS:
        p.append(f"renovation {row['renovation']!r}")
    for key in ("new_building", "pets_allowed", "parking"):
        if not _opt_bool(row[key]):
            p.append(f"{key} must be true/false/null")
    if row["min_term_months"] is not None and not (_int(row["min_term_months"]) and 1 <= row["min_term_months"] <= 120):
        p.append("min_term_months must be 1..120")
    if row["commission_pct"] is not None and not (_num(row["commission_pct"]) and 0 <= row["commission_pct"] <= 100):
        p.append("commission_pct must be 0..100")
    if not (isinstance(row["listed_at"], str) and ISO_TS_RE.match(row["listed_at"])):
        p.append("listed_at must be ISO 8601 UTC with +00:00")
    photos = row[PHOTOS_EMBED]
    if not isinstance(photos, list) or not photos:
        p.append("needs at least one photo")
    else:
        positions = [ph.get("position") for ph in photos]
        if positions != list(range(len(photos))):
            p.append(f"photo positions must be 0..n-1 in order, got {positions}")
        for ph in photos:
            if set(ph) != set(PHOTO_COLUMNS):
                p.append(f"photo keys {sorted(ph)}")
                continue
            if not (isinstance(ph["path"], str) and PHOTO_PATH_RE.match(ph["path"])
                    and ph["path"].split("/")[0] == str(row["id"])):
                p.append(f"photo path {ph['path']!r}")
            if not (_int(ph["w"]) and _int(ph["h"]) and 0 < ph["w"] <= 32767 and 0 < ph["h"] <= 32767):
                p.append(f"photo size {ph.get('w')}x{ph.get('h')}")
    return p


def validate_district(row: dict[str, Any]) -> list[str]:
    p: list[str] = []
    if set(row) != set(DISTRICT_COLUMNS):
        return [f"keys {sorted(row)}"]
    if not (isinstance(row["slug"], str) and SLUG_RE.match(row["slug"])):
        p.append(f"slug {row['slug']!r}")
    if not i18n_ok(row["name"]):
        p.append("name must have ru/en/ka")
    if not in_georgia(row["lat"], row["lng"]):
        p.append("centre outside Georgia")
    if not _int(row["sort_order"]):
        p.append("sort_order must be an integer")
    return p


def validate_source(src: dict[str, Any]) -> list[str]:
    p: list[str] = []
    if set(src) != set(SOURCE_COLUMNS):
        return [f"keys {sorted(src)}"]
    if not (_int(src["source_post_id"]) and src["source_post_id"] > 0):
        p.append("source_post_id")
    if not (isinstance(src["source_date"], str) and ISO_TS_RE.match(src["source_date"])):
        p.append("source_date")
    if not (isinstance(src["source_url"], str) and SOURCE_URL_RE.match(src["source_url"])):
        p.append("source_url")
    return p

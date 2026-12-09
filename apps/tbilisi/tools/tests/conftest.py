"""Shared fixtures. Everything is INVENTED (no client data) and offline (no network, no database)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest

TOOLS_DIR = Path(__file__).resolve().parents[1]
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

from PIL import Image  # noqa: E402

from tbimport.paths import ImportLayout  # noqa: E402


def make_lot(object_id: int = 901, message_id: int = 7001, **over: Any) -> dict[str, Any]:
    lot = {
        "message_id": message_id,
        "date": "2026-11-20T10:00:00Z",
        "url": f"https://t.me/examplechan/{message_id}",
        "object_id": str(object_id),
        "deal": "long_rent",
        "price_amount": 650,
        "price_currency": "USD",
        "price_period": "month",
        "district": "Районы Важа-Пшавела",
        "district_tag": "РайоныВажаПшавела",
        "street_or_landmark": "ул. Примерная 12",
        "map_url": "https://www.google.com/maps/search/?api=1&query=%D1%83%D0%BB.%20%D0%9F%D1%80%D0%B8%D0%BC%D0%B5%D1%80%D0%BD%D0%B0%D1%8F%2012%2C%20Tbilisi",
        "bedrooms": 2,
        "area_m2": 61.5,
        "floor": 4,
        "floors_total": 10,
        "building_type": None,
        "renovation": "#НовыйРемонт",
        "parking": None,
        "pets_allowed": None,
        "commission": "0%",
        "min_term": "#6Месяцев",
        "contact": "@someone_invented",
        "photos": [f"posts/{message_id}/01.jpg", f"posts/{message_id}/02.jpg"],
    }
    lot.update(over)
    return lot


def make_translation(**over: Any) -> dict[str, Any]:
    tr = {
        "address": {"en": "Primernaya St 12", "ka": "პრიმერნაიას ქ. 12"},
        "description": {
            "ru": "Квартира с двумя спальнями. Площадь 61,5 м².",
            "en": "Two-bedroom apartment. 61.5 m².",
            "ka": "2 საძინებლიანი ბინა. ფართი — 61,5 მ².",
        },
    }
    tr.update(over)
    return tr


def write_jpeg(path: Path, size: tuple[int, int] = (1200, 900), color: tuple[int, int, int] = (120, 140, 160)) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", size, color).save(path, "JPEG", quality=85)


@pytest.fixture
def import_dir(tmp_path: Path) -> ImportLayout:
    """An _import folder with one invented lot, its translation and two photos (1200x900 and 600x800)."""
    layout = ImportLayout(tmp_path / "_import")
    lot = make_lot()
    layout.root.mkdir(parents=True)
    layout.lots.write_text(json.dumps([lot], ensure_ascii=False), encoding="utf-8")
    layout.translations.write_text(json.dumps({"listings": {"901": make_translation()}}, ensure_ascii=False),
                                   encoding="utf-8")
    write_jpeg(layout.root / "posts" / "7001" / "01.jpg", (1200, 900))
    write_jpeg(layout.root / "posts" / "7001" / "02.jpg", (600, 800))
    return layout

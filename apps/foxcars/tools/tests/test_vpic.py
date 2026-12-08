"""Body type by partial VIN (NHTSA vPIC): key, class mapping, crossover fix, car assembly.

Offline only — the cache is written by hand; VINs and posts are invented.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from fcimport.build import build_car
from fcimport.parse import parse_lot
from fcimport.paths import ImportLayout
from fcimport.vpic import BODIES, body_for, body_from_class, is_offroad, load_cache, vin_key


def test_vin_key() -> None:
    assert vin_key("1ABCD23E45F******", 2021) == "1ABCD23E45F|2021"
    assert vin_key("1abcd23e45f******", 2021) == "1ABCD23E45F|2021"
    assert vin_key("1ABCD23E45FG*****", 2021) == "1ABCD23E45F|2021"
    assert vin_key("1ABCD23******", 2021) is None  # меньше 11 видимых знаков
    assert vin_key(None, 2021) is None
    assert vin_key("1ABCD23E45F******", None) is None


@pytest.mark.parametrize(
    ("body_class", "body"),
    [
        ("Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]", "crossover"),
        ("Crossover Utility Vehicle [CUV]", "crossover"),
        ("Sport Utility Truck [SUT]", "pickup"),
        ("Pickup", "pickup"),
        ("Sedan/Saloon", "sedan"),
        ("Hatchback/Liftback/Notchback", "hatchback"),
        ("Wagon", "wagon"),
        ("Convertible/Cabriolet", "convertible"),
        ("Roadster", "convertible"),
        ("Coupe", "coupe"),
        ("Minivan", "minivan"),
        ("Cargo Van", "van"),
        ("Incomplete - Chassis Cab (Single Cab)", "other"),
        ("", None),
        (None, None),
    ],
)
def test_body_from_class(body_class: str | None, body: str | None) -> None:
    assert body_from_class(body_class) == body
    assert body is None or body in BODIES


def test_body_for_flags_and_crossover_fix() -> None:
    assert body_for(None, "TOYOTA") == ([], ["body_unknown"])
    assert body_for({"BodyClass": None, "Make": "TOYOTA"}, "TOYOTA") == ([], ["body_unknown"])
    assert body_for({"BodyClass": "Pickup", "Make": "FORD"}, "TOYOTA") == (["pickup"], ["vin_make_mismatch"])
    # марки сравниваем без регистра, пробелов и дефисов
    assert body_for({"BodyClass": "Sedan/Saloon", "Make": "Mercedes-Benz"}, "MERCEDES-BENZ") == (["sedan"], [])
    # кроссоверы, закодированные в VIN как легковые
    hatch = {"BodyClass": "Hatchback/Liftback/Notchback", "Make": "NISSAN"}
    assert body_for(hatch, "NISSAN", "ROGUE SPORT") == (["crossover"], [])
    assert body_for({"BodyClass": "Wagon", "Make": "LEXUS"}, "LEXUS", "UX 250H") == (["crossover"], [])
    # настоящий хэтчбек и универсал не трогаем
    assert body_for({"BodyClass": "Hatchback/Liftback/Notchback", "Make": "SUBARU"}, "SUBARU", "IMPREZA") == (
        ["hatchback"],
        [],
    )
    assert body_for({"BodyClass": "Wagon", "Make": "VOLKSWAGEN"}, "VOLKSWAGEN", "GOLF ALLTRACK") == (["wagon"], [])


def test_build_car_body(tmp_path: Path) -> None:
    text = "2021 TOYOTA RAV4 LE\nЦена аукциона (Buy Now): $9 900.\nVIN: 2T3ABCDE1MW******"
    row = {"post_id": 7, "date": "2026-01-01T00:00:00Z", "edit_date": None, "text": text}
    media = {"video": None, "photos": []}
    car = build_car(row, parse_lot(text), None, media, [], {"BodyClass": "Sport Utility Vehicle", "Make": "TOYOTA"})
    assert car["body"] == ["crossover"] and "body_unknown" not in car["flags"]
    keys = list(car)
    assert keys.index("body") == keys.index("trim") + 1

    bare = build_car(row, parse_lot(text), None, media, [])
    assert bare["body"] == [] and "body_unknown" in bare["flags"]


def test_load_cache(tmp_path: Path) -> None:
    layout = ImportLayout(tmp_path)
    assert load_cache(layout) == {}
    layout.vpic.write_text(json.dumps({"results": {"1ABCD23E45F|2021": {"BodyClass": "Pickup"}}}), encoding="utf-8")
    assert load_cache(layout) == {"1ABCD23E45F|2021": {"BodyClass": "Pickup"}}


@pytest.mark.parametrize(
    ("make", "model", "offroad"),
    [
        ("JEEP", "WRANGLER", True),
        ("JEEP", "WRANGLER UNLIMITED", True),
        ("JEEP", "WAGONEER", True),
        ("JEEP", "WAGONEER S", False),  # электро-кроссовер на несущем кузове
        ("JEEP", "GRAND CHEROKEE", False),
        ("FORD", "BRONCO", True),
        ("FORD", "BRONCO SPORT", False),
        ("TOYOTA", "4RUNNER", True),
        ("TOYOTA", "RAV4", False),
        ("LEXUS", "GX 460", True),
        ("LEXUS", "NX 300", False),
        ("LAND ROVER", "RANGE ROVER", True),
        ("LAND ROVER", "RANGE ROVER SPORT", True),
        ("LAND ROVER", "RANGE ROVER VELAR", False),
        ("LAND ROVER", "RANGE ROVER EVOQUE", False),
        ("LAND ROVER", "DISCOVERY", True),
        ("LAND ROVER", "DISCOVERY SPORT", False),
        ("MERCEDES-BENZ", "G 550", True),
        ("MERCEDES-BENZ", "AMG G 63", True),
        ("MERCEDES-BENZ", "GLE 350", False),
        ("MERCEDES-BENZ", "AMG GLC 43", False),
        ("INFINITI", "QX80", True),
        ("INFINITI", "QX60", False),
        ("TOYOTA", "GX", False),  # марка решает: GX рамный только у LEXUS
    ],
)
def test_is_offroad(make: str, model: str, offroad: bool) -> None:
    assert is_offroad(make, model) is offroad


def test_body_for_offroad_only_from_suv_class() -> None:
    suv = {"BodyClass": "Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]", "Make": "JEEP"}
    assert body_for(suv, "JEEP", "WRANGLER UNLIMITED") == (["offroad"], [])
    assert body_for(suv, "JEEP", "COMPASS") == (["crossover"], [])
    # пикап на той же раме остаётся пикапом
    assert body_for({"BodyClass": "Pickup", "Make": "JEEP"}, "JEEP", "WRANGLER") == (["pickup"], [])


def test_grand_cherokee_is_crossover_and_offroad() -> None:
    suv = {"BodyClass": "Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]", "Make": "JEEP"}
    for model in ("GRAND CHEROKEE", "GRAND CHEROKEE L", "GRAND CHEROKEE 4XE"):
        assert body_for(suv, "JEEP", model) == (["crossover", "offroad"], [])
    assert body_for(suv, "JEEP", "CHEROKEE") == (["crossover"], [])
    assert body_for(suv, "JEEP", "GRAND WAGONEER") == (["offroad"], [])

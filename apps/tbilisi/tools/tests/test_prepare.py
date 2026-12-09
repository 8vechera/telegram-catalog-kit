"""prepare: invented lot → frontend row shape, location fallbacks, photos, contact guard, idempotency."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from PIL import Image

from conftest import make_lot, make_translation, write_jpeg
from tbimport.paths import ImportLayout, read_json
from tbimport.prepare import PrepareError, clean_address_ru, find_leaks, iso_utc, run_prepare
from tbimport.schema import LISTING_COLUMNS, LISTING_SELECT, PHOTOS_EMBED

OFFLINE = {"fetch": lambda _url: pytest.fail("network must not be used")}


def _rewrite(layout: ImportLayout, lots: list | None = None, translations: dict | None = None) -> None:
    if lots is not None:
        layout.lots.write_text(json.dumps(lots, ensure_ascii=False), encoding="utf-8")
    if translations is not None:
        layout.translations.write_text(json.dumps({"listings": translations}, ensure_ascii=False), encoding="utf-8")


def test_row_has_exactly_the_contract_shape(import_dir: ImportLayout) -> None:
    summary = run_prepare(import_dir, **OFFLINE)
    assert summary["listings"] == 1 and summary["photos"] == 2
    doc = read_json(import_dir.listings)
    assert doc["select"] == LISTING_SELECT and doc["schema_version"] == 1
    row = doc["listings"][0]
    assert list(row) == [*LISTING_COLUMNS, PHOTOS_EMBED]
    assert row["id"] == 901 and row["deal_type"] == "long_term_rent" and row["price_usd"] == 650
    assert (row["bedrooms"], row["area_m2"], row["floor"], row["floors_total"]) == (2, 61.5, 4, 10)
    assert row["district"] == "vazha-pshavela"
    assert row["address"] == {"ru": "ул. Примерная 12", "en": "Primernaya St 12", "ka": "პრიმერნაიას ქ. 12"}
    assert set(row["description"]) == {"ru", "en", "ka"}
    assert (row["renovation"], row["min_term_months"], row["commission_pct"]) == ("new", 6, 0.0)
    assert (row["new_building"], row["pets_allowed"], row["parking"]) == (None, None, None)
    assert row["listed_at"] == "2026-11-20T10:00:00+00:00"
    assert row[PHOTOS_EMBED] == [
        {"position": 0, "path": "901/01", "w": 1080, "h": 810},
        {"position": 1, "path": "901/02", "w": 600, "h": 800},  # never upscaled
    ]
    assert [d["slug"] for d in doc["districts"]][:3] == ["mtatsminda", "vake", "saburtalo"]
    assert read_json(import_dir.sources) == {"901": {
        "source_post_id": 7001, "source_date": "2026-11-20T10:00:00+00:00",
        "source_url": "https://t.me/examplechan/7001"}}


def test_text_search_link_falls_back_to_district_centre(import_dir: ImportLayout) -> None:
    run_prepare(import_dir, **OFFLINE)
    row = read_json(import_dir.listings)["listings"][0]
    assert (row["lat"], row["lng"]) == (41.723, 44.741)  # Vazha-Pshavela centre
    assert (row["location_precision"], row["location_radius_m"]) == ("approximate", 1000)
    assert "текстовый поиск" in import_dir.report.read_text(encoding="utf-8")


def test_pin_link_and_manual_location(import_dir: ImportLayout) -> None:
    lots = [make_lot(), make_lot(902, 7002, map_url="https://maps.google.com/?q=41.7111,44.7622", photos=[])]
    write_jpeg(import_dir.root / "posts" / "7002" / "01.jpg")
    lots[1]["photos"] = ["posts/7002/01.jpg"]
    trs = {"901": make_translation(location={"lat": 41.73, "lng": 44.75}), "902": make_translation()}
    _rewrite(import_dir, lots, trs)
    run_prepare(import_dir, **OFFLINE)
    rows = {r["id"]: r for r in read_json(import_dir.listings)["listings"]}
    assert (rows[901]["lat"], rows[901]["location_precision"], rows[901]["location_radius_m"]) == (41.73, "exact", None)
    assert (rows[902]["lat"], rows[902]["lng"], rows[902]["location_precision"]) == (41.7111, 44.7622, "exact")


def test_manual_approximate_location_with_note(import_dir: ImportLayout) -> None:
    loc = {"lat": 41.7202, "lng": 44.7393, "precision": "approximate", "radius_m": 150, "note": "геокодинг: дом найден"}
    _rewrite(import_dir, [make_lot()], {"901": make_translation(location=loc)})
    run_prepare(import_dir, **OFFLINE)
    row = read_json(import_dir.listings)["listings"][0]
    assert (row["lat"], row["lng"], row["location_precision"], row["location_radius_m"]) == (
        41.7202, 44.7393, "approximate", 150)
    assert "вручную (translations.json): геокодинг: дом найден" in import_dir.report.read_text(encoding="utf-8")


def test_short_link_is_resolved_once_and_cached(import_dir: ImportLayout) -> None:
    _rewrite(import_dir, [make_lot(map_url="https://maps.app.goo.gl/Invented1")])
    calls: list[str] = []

    def fetch(url: str) -> str:
        calls.append(url)
        return "https://www.google.com/maps/place/x/data=!3d41.7001!4d44.8002"

    run_prepare(import_dir, fetch=fetch)
    run_prepare(import_dir, fetch=fetch)
    assert len(calls) == 1
    row = read_json(import_dir.listings)["listings"][0]
    assert (row["lat"], row["lng"], row["location_precision"]) == (41.7001, 44.8002, "exact")


def test_no_resolve_keeps_short_link_offline(import_dir: ImportLayout) -> None:
    _rewrite(import_dir, [make_lot(map_url="https://maps.app.goo.gl/Invented1")])
    run_prepare(import_dir, resolve_links=False, **OFFLINE)
    assert read_json(import_dir.listings)["listings"][0]["location_precision"] == "approximate"


def test_contacts_never_reach_the_output(import_dir: ImportLayout) -> None:
    (import_dir.root / "channel").mkdir()
    (import_dir.root / "channel" / "meta.json").write_text(
        json.dumps({"username": "examplechan", "contact_in_posts": "@example_manager"}), encoding="utf-8")
    run_prepare(import_dir, **OFFLINE)
    text = import_dir.listings.read_text(encoding="utf-8")
    assert "someone_invented" not in text and "examplechan" not in text and "t.me" not in text

    for bad in ("Пишите @example_manager", "Звоните +995 555 12 34 56", "Смотрите t.me/x", "#Сабуртало", "Уют 🏠",
                "Канал examplechan рядом"):
        _rewrite(import_dir, translations={"901": make_translation(
            description={"ru": bad, "en": "Two-bedroom apartment.", "ka": "2 საძინებლიანი ბინა."})})
        with pytest.raises(PrepareError):
            run_prepare(import_dir, **OFFLINE)


def test_find_leaks_ignores_plain_text() -> None:
    assert find_leaks({"ru": "Площадь 40 м², этаж 21 из 25. Без комиссии."}, ["examplechan"]) == []


def test_missing_translation_writes_a_template(import_dir: ImportLayout) -> None:
    _rewrite(import_dir, translations={})
    with pytest.raises(PrepareError, match="901"):
        run_prepare(import_dir, **OFFLINE)
    todo = read_json(import_dir.translations_todo)["listings"]["901"]
    assert todo["address"]["ru"] == "ул. Примерная 12" and todo["description"] == {"ru": "", "en": "", "ka": ""}
    assert not import_dir.listings.exists()


def test_incomplete_translation_is_refused(import_dir: ImportLayout) -> None:
    _rewrite(import_dir, translations={"901": make_translation(address={"en": "Primernaya St 12"})})
    with pytest.raises(PrepareError, match="address"):
        run_prepare(import_dir, **OFFLINE)


def test_errors_are_collected_and_nothing_is_written(import_dir: ImportLayout) -> None:
    _rewrite(import_dir, [make_lot(district_tag="Атлантида", district="Атлантида"),
                          make_lot(902, 7002, price_currency="GEL")],
             {"901": make_translation(), "902": make_translation()})
    with pytest.raises(PrepareError) as exc:
        run_prepare(import_dir, **OFFLINE)
    assert "#901" in str(exc.value) and "#902" in str(exc.value)
    assert not import_dir.listings.exists()


def test_photos_are_reused_on_the_second_run(import_dir: ImportLayout) -> None:
    first = run_prepare(import_dir, **OFFLINE)
    second = run_prepare(import_dir, **OFFLINE)
    assert (first["photos_reused"], second["photos_reused"]) == (0, 2)
    assert run_prepare(import_dir, force_photos=True, **OFFLINE)["photos_reused"] == 0
    with Image.open(import_dir.photo_file("901/01", 400)) as im:
        assert im.size == (400, 300) and im.format == "WEBP"
        assert "exif" not in im.info


def test_helpers() -> None:
    assert iso_utc("2026-11-18T13:18:23Z") == "2026-11-18T13:18:23+00:00"
    assert iso_utc("2026-11-18T17:18:23+04:00") == "2026-11-18T13:18:23+00:00"
    assert clean_address_ru("пр. Примерный 0")[0] == "пр. Примерный"
    assert clean_address_ru("ул. Тест  5ა")[1] == ["в адресе грузинская буква (номер дома вроде «5ა»)"]


def test_photo_outside_import_dir_is_refused(import_dir: ImportLayout, tmp_path: Path) -> None:
    write_jpeg(tmp_path / "outside.jpg")
    _rewrite(import_dir, [make_lot(photos=["../outside.jpg"])])
    with pytest.raises(PrepareError, match="вне _import"):
        run_prepare(import_dir, **OFFLINE)

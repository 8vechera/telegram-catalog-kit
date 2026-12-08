"""review.html helpers on invented lots: sampling, highlighting, escaping."""

from __future__ import annotations

from typing import Any

from fcimport.parse import parse_lot
from fcimport.review import field_spans, highlight, pick_sample, render

TEXT = "\n".join([
    "2019 LAND ROVER RANGE ROVER SPORT HSE",
    "Цена аукциона (Buy Now): $21 000. Комиссия отдельно.",
    "Пробег: 30 500 миль (фактический).",
    "3,0 л турбо · 355 л.с. · бензин · автомат · полный привод.",
    "",
    "Комплектация: HSE.",
    "Run & Drive: не заводится. Ключа нет.",
    "Подушки безопасности сработали.",
    "Повреждения: передняя часть, крыша.",
    "Документ: SALVAGE (Ohio); отметка FLOOD.",
    "Продавец: страховая компания.",
    "Штат: Огайо.",
    "Дата аукциона: 2 декабря 2026.",
    "VIN: SALWR2RE0KA******",
    "Основное замечание: <b>тест</b>",
])


def car_from(text: str, post_id: int = 1, make: str | None = None, flags: list[str] | None = None) -> dict[str, Any]:
    res = parse_lot(text)
    f = dict(res.fields)
    if make:
        f["make"] = make
    return {
        "id": f"fc-{post_id}",
        "source": {"post_id": post_id, "date": "2026-01-01T00:00:00Z", "edit_date": None,
                   "url": f"https://t.me/FoxCars_katalog/{post_id}"},
        **f,
        "media": {"video": None, "photos": [{"position": 0, "src": f"photos/{post_id}/01", "w": 1080, "h": 810}]},
        "flags": res.flags if flags is None else flags,
        "raw_text": text,
    }


def test_field_spans_cover_parsed_values() -> None:
    car = car_from(TEXT)
    spans = field_spans(TEXT, car)
    got = {names: TEXT[s:e] for s, e, names in spans}
    assert got[("year",)] == "2019"
    assert got[("make",)] == "LAND ROVER"
    assert got[("model",)] == "RANGE ROVER SPORT"
    assert got[("price_usd",)] == "$21 000"
    assert got[("mileage_mi",)] == "30 500"
    assert got[("mileage_actual",)] == "фактический"
    assert got[("engine_l",)].strip() == "3,0 л"
    assert got[("turbo",)] == "турбо"
    assert got[("power_hp",)] == "355 л.с."
    assert got[("run_drive", "run_drive_text")] == "не заводится"
    assert got[("keys", "run_drive_text")] == "Ключа нет"
    assert got[("airbags_deployed",)] == "Подушки безопасности сработали"
    assert got[("title_type",)] == "SALVAGE" and got[("title_note",)] == "отметка FLOOD"
    assert got[("state", "state_code")] == "Огайо"
    assert got[("vin_masked",)] == "SALWR2RE0KA******"
    damage = [TEXT[s:e] for s, e, n in spans if n == ("damage",)]
    assert damage == ["передняя часть", "крыша"]
    # spans never overlap
    assert all(a[1] <= b[0] for a, b in zip(spans, spans[1:], strict=False))


def test_highlight_escapes_html() -> None:
    car = car_from(TEXT)
    out = highlight(TEXT, field_spans(TEXT, car))
    assert "<b>" not in out and "&lt;b&gt;тест&lt;/b&gt;" in out
    assert '<mark data-f="price_usd">$21 000</mark>' in out


def test_null_values_are_not_highlighted() -> None:
    text = TEXT.replace("355 л.с. · ", "").replace("Подушки безопасности сработали.", "Состояние подушек не указано.")
    car = car_from(text)
    names = {n for _, _, ns in field_spans(text, car) for n in ns}
    assert "power_hp" not in names and "airbags_deployed" not in names


def test_pick_sample_is_stratified_and_deterministic() -> None:
    cars = []
    for i in range(60):
        make = ["TOYOTA", "FORD", "KIA", "BMW", "AUDI", "MAZDA"][i % 6]
        flags = ["power_missing"] if i in (5, 17) else (["trim_missing"] if i == 33 else [])
        cars.append(car_from(TEXT, post_id=100 + i, make=make, flags=flags))
    a = pick_sample(cars, 10, seed=3)
    b = pick_sample(cars, 10, seed=3)
    assert [c["id"] for c in a] == [c["id"] for c in b]
    assert len(a) == 10 and len({c["id"] for c in a}) == 10
    assert len({c["make"] for c in a}) == 6  # every make present
    assert sum(1 for c in a if c["flags"]) == 3  # all flagged lots (fewer than n // 4 + ...)
    assert pick_sample(cars, 100, seed=1).__len__() == 60


def test_render_page_has_controls() -> None:
    page = render([car_from(TEXT, post_id=7)], total=1, seed=1, generated="now")
    for needle in ('id="copy"', 'id="fallback"', 'class="js-comment"', 'class="js-checked"',
                   'data-f="price_usd"', 'src="photos/7/01-1080.webp"', "prefers-color-scheme:dark",
                   'name="viewport"', "https://t.me/FoxCars_katalog/7"):
        assert needle in page, needle

"""Parser tests on INVENTED posts (no real FoxCars texts in git)."""

from __future__ import annotations

from typing import Any

import pytest

from fcimport.parse import parse_auction_date, parse_lot, split_make_model
from fcimport.states import STATES_RU, state_code

BASE: dict[str, str | None] = {
    "title": "2021 TOYOTA CAMRY SE",
    "price": "Цена аукциона (Buy Now): $9 900. Комиссия аукциона, наша комиссия и доставка оплачиваются отдельно.",
    "mileage": "Пробег: 41 200 миль (фактический).",
    "engine": "2,5 л · 203 л.с. · бензин · автомат · передний привод.",
    "blank": "",
    "trim": "Комплектация: SE.",
    "run": "Run & Drive: заводится и передвигается. Ключ есть.",
    "airbags": "Подушки безопасности целы.",
    "damage": "Повреждения: передняя часть, левая сторона.",
    "doc": "Документ: SALVAGE (Texas); отметка BRANDED IF REBUILT.",
    "seller": "Продавец: страховая компания.",
    "state": "Штат: Техас.",
    "date": "Дата аукциона: 3 декабря 2026.",
    "vin": "VIN: 4T1G11AK0MU******",
    "blank2": "",
    "footer": "Все доступные опции и подробности об автомобиле предоставим по запросу.",
}


def post(**overrides: str | None) -> str:
    """Invented lot post; ``key=None`` drops the line, ``extra=...`` appends a line."""
    lines = {**BASE, **{k: v for k, v in overrides.items() if k != "extra"}}
    out = [v for v in lines.values() if v is not None]
    if "extra" in overrides:
        out.insert(5, overrides["extra"])  # type: ignore[arg-type]
    return "\n".join(out)


def fields(**overrides: str | None) -> tuple[dict[str, Any], list[str]]:
    res = parse_lot(post(**overrides))
    return res.fields, res.flags


def test_full_post() -> None:
    f, flags = fields()
    assert flags == []
    assert f == {
        "title": "2021 TOYOTA CAMRY SE", "year": 2021, "make": "TOYOTA", "model": "CAMRY",
        "trim": "SE", "price_usd": 9900, "mileage_mi": 41200, "mileage_actual": True,
        "engine_l": 2.5, "turbo": False, "power_hp": 203, "fuel": "gasoline",
        "transmission": "automatic", "drive": "fwd", "run_drive": "runs_drives",
        "run_drive_text": "заводится и передвигается. Ключ есть.", "keys": True,
        "airbags_deployed": False, "damage": ["передняя часть", "левая сторона"],
        "title_type": "SALVAGE", "title_state": "Texas", "title_note": "отметка BRANDED IF REBUILT",
        "seller": "страховая компания", "state": "Техас", "state_code": "TX",
        "auction_date": "2026-12-03", "vin_masked": "4T1G11AK0MU******",
    }


@pytest.mark.parametrize("missing", ["price", "mileage", "run", "airbags", "damage", "doc",
                                     "seller", "state", "date", "vin", "engine", "trim"])
def test_missing_line_gives_null_and_flag(missing: str) -> None:
    f, flags = fields(**{missing: None})
    expected_flag = {
        "price": "price_missing", "mileage": "mileage_missing", "run": "run_drive_missing",
        "airbags": "airbags_missing", "damage": "damage_missing", "doc": "doc_missing",
        "seller": "seller_missing", "state": "state_missing", "date": "auction_date_missing",
        "vin": "vin_missing", "engine": "engine_line_missing", "trim": "trim_missing",
    }[missing]
    assert expected_flag in flags
    field_of = {
        "price": "price_usd", "mileage": "mileage_mi", "run": "run_drive",
        "airbags": "airbags_deployed", "doc": "title_type", "seller": "seller", "state": "state",
        "date": "auction_date", "vin": "vin_masked", "engine": "fuel", "trim": "trim",
    }
    if missing == "damage":
        assert f["damage"] == []
    else:
        assert f[field_of[missing]] is None


def test_trim_missing_keeps_whole_rest_as_model() -> None:
    f, flags = fields(title="2020 SUBARU WRX STI", trim=None)
    assert (f["make"], f["model"], f["trim"]) == ("SUBARU", "WRX STI", None)
    assert "trim_missing" in flags


@pytest.mark.parametrize(
    ("line", "mileage", "actual", "flag"),
    [
        ("Пробег: 12 345 миль (не подтверждён).", 12345, False, None),
        ("Пробег: 99 999 миль (превышен предел одометра).", 99999, False, None),
        ("Пробег: Н/Д миль (панель не работает).", None, False, "mileage_missing"),
        ("Пробег: 7 миль.", 7, None, "mileage_note_missing"),
        ("Пробег: 12 345 мили, фактический.", 12345, True, None),
        ("Пробег: примерно много.", None, None, "mileage_unparsed"),
    ],
)
def test_mileage_variants(line: str, mileage: int | None, actual: bool | None, flag: str | None) -> None:
    f, flags = fields(mileage=line)
    assert (f["mileage_mi"], f["mileage_actual"]) == (mileage, actual)
    if flag:
        assert flag in flags


def test_electric_without_volume() -> None:
    f, flags = fields(title="2023 TESLA MODEL Y LONG RANGE", trim="Комплектация: LONG RANGE.",
                      engine="электро · автомат · задний привод.")
    assert (f["make"], f["model"]) == ("TESLA", "MODEL Y")
    assert (f["fuel"], f["engine_l"], f["turbo"], f["drive"]) == ("electric", None, False, "rwd")
    assert "engine_volume_missing" not in flags
    assert "power_missing" in flags


def test_diesel_without_volume_is_flagged() -> None:
    f, flags = fields(engine="дизель · КПП не указана · полный привод.")
    assert (f["fuel"], f["transmission"], f["drive"], f["engine_l"]) == ("diesel", None, "awd", None)
    assert {"engine_volume_missing", "transmission_not_specified", "power_missing"} <= set(flags)
    assert "transmission_missing" not in flags


def test_turbo_flex_manual() -> None:
    f, _ = fields(engine="2,0 л турбо · 250 л.с. · бензин / E85 · механика · полный привод.")
    assert (f["engine_l"], f["turbo"], f["power_hp"]) == (2.0, True, 250)
    assert (f["fuel"], f["transmission"], f["drive"]) == ("flex", "manual", "awd")


def test_unknown_engine_token() -> None:
    f, flags = fields(engine="3,5 л · V6 · 290 л.с. · бензин · автомат · полный привод.")
    assert "engine_token_unknown" in flags
    assert (f["engine_l"], f["power_hp"]) == (3.5, 290)


@pytest.mark.parametrize(
    ("title", "trim", "make", "model"),
    [
        ("2019 LAND ROVER RANGE ROVER SPORT HSE", "HSE", "LAND ROVER", "RANGE ROVER SPORT"),
        ("2020 ALFA ROMEO STELVIO TI SPORT", "TI SPORT", "ALFA ROMEO", "STELVIO"),
        ("2018 MERCEDES-BENZ GLC 300 4MATIC", "GLC 300 4MATIC", "MERCEDES-BENZ", None),
        ("2022 ASTON MARTIN DBX BASE", "BASE", "ASTON MARTIN", "DBX"),
        ("2017 ROLLS-ROYCE GHOST BASE", "BASE", "ROLLS-ROYCE", "GHOST"),
    ],
)
def test_multiword_makes(title: str, trim: str, make: str, model: str | None) -> None:
    f, flags = fields(title=title, trim=f"Комплектация: {trim}.")
    assert (f["make"], f["model"]) == (make, model)
    assert "make_unknown" not in flags
    assert ("model_missing" in flags) == (model is None)


def test_split_make_model_hyphen_variants() -> None:
    assert split_make_model("MERCEDES BENZ GLE 350") == ("MERCEDES-BENZ", "GLE 350")
    assert split_make_model("LAND ROVER") == ("LAND ROVER", "")
    assert split_make_model("LANDMARK X") == ("LANDMARK", "X")


def test_unknown_make_is_flagged_not_changed() -> None:
    f, flags = fields(title="2024 ZORKMOBILE QX SE")
    assert f["make"] == "ZORKMOBILE"
    assert "make_unknown" in flags


def test_trim_not_at_end_of_title() -> None:
    f, flags = fields(title="2021 TOYOTA CAMRY XSE V6", trim="Комплектация: SE.")
    assert f["model"] == "CAMRY XSE V6"
    assert "trim_not_in_title" in flags


def test_title_not_uppercase() -> None:
    f, flags = fields(title="2017 Toyota Camry SE")
    assert (f["make"], f["model"], f["title"]) == ("TOYOTA", "CAMRY", "2017 Toyota Camry SE")
    assert "title_not_uppercase" in flags


@pytest.mark.parametrize(
    ("value", "run_drive", "keys", "flags_expected"),
    [
        ("не заводится. Ключа нет.", "no_start", False, set()),
        ("заводится. Ключ есть.", "starts", True, set()),
        ("не проверялось. Ключ есть.", "unknown", True, set()),
        ("едет боком. Ключ есть.", None, True, {"run_drive_unknown"}),
        ("заводится и передвигается.", "runs_drives", None, {"keys_unknown"}),
    ],
)
def test_run_drive_and_keys(value: str, run_drive: str | None, keys: bool | None,
                            flags_expected: set[str]) -> None:
    f, flags = fields(run=f"Run & Drive: {value}")
    assert (f["run_drive"], f["keys"], f["run_drive_text"]) == (run_drive, keys, value)
    assert flags_expected <= set(flags)


@pytest.mark.parametrize(
    ("line", "deployed", "flag"),
    [
        ("Подушки безопасности сработали.", True, None),
        ("Подушки безопасности целы.", False, None),
        ("Состояние подушек не указано.", None, "airbags_not_specified"),
        ("Подушки безопасности отсутствуют.", None, "airbags_absent"),
        ("Подушки безопасности частично.", None, "airbags_unknown"),
    ],
)
def test_airbags(line: str, deployed: bool | None, flag: str | None) -> None:
    f, flags = fields(airbags=line)
    assert f["airbags_deployed"] is deployed
    if flag:
        assert flag in flags


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("Документ: CLEAR (Ohio).", ("CLEAR", "Ohio", None)),
        ("Документ: SALVAGE - 75% OR LESS (New York).", ("SALVAGE - 75% OR LESS", "New York", None)),
        ("Документ: MV-907A (New York); отметка PARTS ONLY.", ("MV-907A", "New York", "отметка PARTS ONLY")),
        ("Документ: Salvage, с отметкой Rebuilt (ранее битый).", (None, None, None)),
    ],
)
def test_document(line: str, expected: tuple[str | None, ...]) -> None:
    f, flags = fields(doc=line)
    assert (f["title_type"], f["title_state"], f["title_note"]) == expected
    assert ("doc_unparsed" in flags) == (expected[0] is None)


def test_unknown_lines_are_flagged_and_kept() -> None:
    res = parse_lot(post(extra="Основное повреждение: справа спереди."))
    assert "unknown_line" in res.flags
    assert ("Основное повреждение", "Основное повреждение: справа спереди.") in res.unknown


def test_price_with_nbsp_and_unparsed_price() -> None:
    f, _ = fields(price="Цена аукциона (Buy Now): $12 345. Комиссия отдельно.")
    assert f["price_usd"] == 12345
    f, flags = fields(price="Цена аукциона (Buy Now): уточняется.")
    assert f["price_usd"] is None and "price_missing" in flags


def test_unknown_state() -> None:
    f, flags = fields(state="Штат: Атлантида.")
    assert (f["state"], f["state_code"]) == ("Атлантида", None)
    assert "state_code_unknown" in flags


def test_damage_single_part_and_vin_format() -> None:
    f, flags = fields(damage="Повреждения: град.", vin="VIN: 123")
    assert f["damage"] == ["град"]
    assert f["vin_masked"] == "123" and "vin_format" in flags


def test_auction_dates() -> None:
    assert parse_auction_date("1 декабря 2026.") == "2026-12-01"
    assert parse_auction_date("30 ноября 2026") == "2026-11-30"
    assert parse_auction_date("31 февраля 2026.") is None
    assert parse_auction_date("завтра") is None
    f, flags = fields(date="Дата аукциона: 31 февраля 2026.")
    assert f["auction_date"] is None and "auction_date_unparsed" in flags


def test_states_dictionary_is_complete() -> None:
    codes = set(STATES_RU.values())
    assert len(STATES_RU) == 51 and len(codes) == 51 and "DC" in codes
    assert state_code("Нью-Йорк") == "NY"
    assert state_code("  западная  вирджиния. ") == "WV"
    assert state_code("Нью - Гэмпшир") == "NH"
    assert state_code("Вашингтон") == "WA"
    assert state_code(None) is None

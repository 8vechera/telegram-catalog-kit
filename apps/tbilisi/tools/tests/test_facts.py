"""Channel facts → typed values; unknown values stop prepare instead of being dropped."""

from __future__ import annotations

import pytest

from tbimport import facts


def test_deal_and_price() -> None:
    assert facts.deal_type("long_rent") == "long_term_rent"
    assert facts.price_usd(650, "USD", "month", "long_term_rent") == 650
    assert facts.price_usd(90.0, "USD", "day", "daily_rent") == 90
    assert facts.price_usd(120000, "USD", None, "sale") == 120000
    with pytest.raises(facts.FactError):
        facts.deal_type("barter")
    with pytest.raises(facts.FactError, match="USD"):
        facts.price_usd(1500, "GEL", "month", "long_term_rent")
    with pytest.raises(facts.FactError, match="период"):
        facts.price_usd(650, "USD", "day", "long_term_rent")
    with pytest.raises(facts.FactError):
        facts.price_usd(650.5, "USD", "month", "long_term_rent")


def test_hashtag_facts() -> None:
    assert facts.renovation("#НовыйРемонт") == "new"
    assert facts.renovation("#ЧёрныйКаркас") == "black_frame"
    assert facts.renovation(None) is None
    assert facts.new_building("#Новостройка") is True
    assert facts.new_building("#СтарыйФонд") is False
    assert facts.pets_allowed(True) is True
    assert facts.pets_allowed("#МожноСЖивотными") is True
    assert facts.parking("#БезПарковки") is False
    with pytest.raises(facts.FactError, match="неизвестно"):
        facts.renovation("#ДизайнерскийРемонт")


def test_min_term() -> None:
    assert facts.min_term_months("#1Месяц") == 1
    assert facts.min_term_months("#6Месяцев") == 6
    assert facts.min_term_months("#Год") == 12
    assert facts.min_term_months("2 года") == 24
    assert facts.min_term_months(3) == 3
    assert facts.min_term_months(None) is None
    with pytest.raises(facts.FactError):
        facts.min_term_months("навсегда")


def test_commission_and_numbers() -> None:
    assert facts.commission_pct("0%") == 0.0
    assert facts.commission_pct("50 %") == 50.0
    assert facts.commission_pct("2,5%") == 2.5
    assert facts.commission_pct(None) is None
    with pytest.raises(facts.FactError):
        facts.commission_pct("половина")
    assert facts.area_m2(61.54) == 61.5
    assert facts.positive_int(4.0, "этаж") == 4
    with pytest.raises(facts.FactError):
        facts.positive_int(None, "спальни", required=True)
    with pytest.raises(facts.FactError):
        facts.positive_int(150, "этаж", hi=100)

"""Channel facts (hashtags and short strings in ``lots.json``) → typed values. Unknown values raise ``FactError``:
better to stop ``prepare`` than to silently drop a fact. New hashtag → add it to the tables below.
"""

from __future__ import annotations

import re
from typing import Any

from .districts import alias_key


class FactError(ValueError):
    pass


DEALS = {
    "long_rent": "long_term_rent",
    "long_term_rent": "long_term_rent",
    "daily_rent": "daily_rent",
    "short_rent": "daily_rent",
    "sale": "sale",
}
#: price period the deal implies (USD per month / per night / total)
DEAL_PERIOD = {"long_term_rent": "month", "daily_rent": "day", "sale": None}

RENOVATION = {
    "новыйремонт": "new",
    "свежийремонт": "new",
    "new": "new",
    "старыйремонт": "old",
    "old": "old",
    "требуетремонта": "needs_repair",
    "needsrepair": "needs_repair",
    "белыйкаркас": "white_frame",
    "whiteframe": "white_frame",
    "черныйкаркас": "black_frame",
    "blackframe": "black_frame",
    "зеленыйкаркас": "green_frame",
    "greenframe": "green_frame",
}
NEW_BUILDING = {"новостройка": True, "новыйдом": True, "newbuilding": True,
                "старыйфонд": False, "старыйдом": False, "oldbuilding": False}
PETS = {"можносживотными": True, "можноспитомцами": True, "животныеразрешены": True, "petsallowed": True,
        "petfriendly": True, "безживотных": False, "нельзясживотными": False, "nopets": False}
PARKING = {"парковка": True, "естьпарковка": True, "parking": True, "безпарковки": False, "noparking": False}


def deal_type(value: Any) -> str:
    if value not in DEALS:
        raise FactError(f"тип сделки {value!r} неизвестен")
    return DEALS[value]


def price_usd(amount: Any, currency: Any, period: Any, deal: str) -> int:
    if currency != "USD":
        raise FactError(f"цена в {currency!r}: поддерживаются только USD (GEL считает приложение по курсу НБГ)")
    if isinstance(amount, bool) or not isinstance(amount, (int, float)) or amount <= 0 or amount != int(amount):
        raise FactError(f"цена {amount!r} — нужна целая сумма > 0")
    want = DEAL_PERIOD[deal]
    if (period or None) != want:
        raise FactError(f"период цены {period!r} не подходит к сделке {deal} (нужен {want!r})")
    return int(amount)


def _lookup(table: dict[str, Any], value: Any, what: str) -> Any:
    if value is None or isinstance(value, bool):
        return value
    if not isinstance(value, str):
        raise FactError(f"{what}: {value!r}")
    key = alias_key(value)
    if key not in table:
        raise FactError(f"{what}: значение {value!r} неизвестно — добавьте в tools/tbimport/facts.py")
    return table[key]


def renovation(value: Any) -> str | None:
    if isinstance(value, bool):
        raise FactError(f"ремонт: {value!r}")
    return _lookup(RENOVATION, value, "ремонт")


def new_building(value: Any) -> bool | None:
    return _lookup(NEW_BUILDING, value, "тип дома")


def pets_allowed(value: Any) -> bool | None:
    return _lookup(PETS, value, "животные")


def parking(value: Any) -> bool | None:
    return _lookup(PARKING, value, "парковка")


_TERM_RE = re.compile(r"(\d+)?\s*(месяц\w*|мес|год\w*|лет|months?|years?)", re.IGNORECASE)


def min_term_months(value: Any) -> int | None:
    """``#1Месяц`` → 1, ``#6Месяцев`` → 6, ``#Год`` / ``1 год`` → 12."""
    if value is None:
        return None
    if isinstance(value, int) and not isinstance(value, bool):
        n = value
    elif isinstance(value, str):
        m = _TERM_RE.search(value.replace("#", " "))
        if not m:
            raise FactError(f"минимальный срок {value!r} не распознан")
        count = int(m.group(1) or 1)
        unit = m.group(2).lower()
        n = count * 12 if unit.startswith(("год", "лет", "year")) else count
    else:
        raise FactError(f"минимальный срок {value!r}")
    if not 1 <= n <= 120:
        raise FactError(f"минимальный срок {n} мес. вне 1..120")
    return n


_PCT_RE = re.compile(r"^\s*(\d{1,3}(?:[.,]\d+)?)\s*%\s*$")


def commission_pct(value: Any) -> float | None:
    """``"0%"`` → 0.0, ``"50 %"`` → 50.0 (numeric(4,1) in the DB)."""
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        pct = float(value)
    elif isinstance(value, str):
        m = _PCT_RE.match(value)
        if not m:
            raise FactError(f"комиссия {value!r} не распознана")
        pct = float(m.group(1).replace(",", "."))
    else:
        raise FactError(f"комиссия {value!r}")
    if not 0 <= pct <= 100:
        raise FactError(f"комиссия {pct}% вне 0..100")
    return round(pct, 1)


def positive_int(value: Any, what: str, *, required: bool = False, lo: int = 0, hi: int = 10_000) -> int | None:
    if value is None:
        if required:
            raise FactError(f"{what}: нет значения")
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != int(value):
        raise FactError(f"{what}: {value!r} — нужно целое")
    n = int(value)
    if not lo <= n <= hi:
        raise FactError(f"{what}: {n} вне {lo}..{hi}")
    return n


def area_m2(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value < 100000:
        raise FactError(f"площадь {value!r}")
    return round(float(value), 1)

"""US states (all 50 + DC): Russian name as written in posts -> USPS code."""

from __future__ import annotations

import re

#: Canonical Russian names. Lookup is case-insensitive, «ё» = «е», hyphens/spaces normalised.
STATES_RU: dict[str, str] = {
    "Алабама": "AL",
    "Аляска": "AK",
    "Аризона": "AZ",
    "Арканзас": "AR",
    "Калифорния": "CA",
    "Колорадо": "CO",
    "Коннектикут": "CT",
    "Делавэр": "DE",
    "Флорида": "FL",
    "Джорджия": "GA",
    "Гавайи": "HI",
    "Айдахо": "ID",
    "Иллинойс": "IL",
    "Индиана": "IN",
    "Айова": "IA",
    "Канзас": "KS",
    "Кентукки": "KY",
    "Луизиана": "LA",
    "Мэн": "ME",
    "Мэриленд": "MD",
    "Массачусетс": "MA",
    "Мичиган": "MI",
    "Миннесота": "MN",
    "Миссисипи": "MS",
    "Миссури": "MO",
    "Монтана": "MT",
    "Небраска": "NE",
    "Невада": "NV",
    "Нью-Гэмпшир": "NH",
    "Нью-Джерси": "NJ",
    "Нью-Мексико": "NM",
    "Нью-Йорк": "NY",
    "Северная Каролина": "NC",
    "Северная Дакота": "ND",
    "Огайо": "OH",
    "Оклахома": "OK",
    "Орегон": "OR",
    "Пенсильвания": "PA",
    "Род-Айленд": "RI",
    "Южная Каролина": "SC",
    "Южная Дакота": "SD",
    "Теннесси": "TN",
    "Техас": "TX",
    "Юта": "UT",
    "Вермонт": "VT",
    "Вирджиния": "VA",
    "Вашингтон": "WA",
    "Западная Вирджиния": "WV",
    "Висконсин": "WI",
    "Вайоминг": "WY",
    "Округ Колумбия": "DC",
}

#: Spelling variants met in Russian texts.
VARIANTS_RU: dict[str, str] = {
    "Делавер": "DE",
    "Гавайские острова": "HI",
    "Иллиной": "IL",
    "Массачуссетс": "MA",
    "Миссиссипи": "MS",
    "Нью-Хэмпшир": "NH",
    "Нью-Хемпшир": "NH",
    "Род Айленд": "RI",
    "Виргиния": "VA",
    "Западная Виргиния": "WV",
    "Вашингтон (штат)": "WA",
    "Штат Вашингтон": "WA",
    "Вашингтон, округ Колумбия": "DC",
    "Вашингтон (округ Колумбия)": "DC",
    "Округ Колумбия (Вашингтон)": "DC",
}


def _norm(name: str) -> str:
    name = name.strip().rstrip(".").strip().lower().replace("ё", "е")
    name = re.sub(r"\s*-\s*", "-", name)
    return re.sub(r"\s+", " ", name)


_LOOKUP: dict[str, str] = {_norm(k): v for k, v in {**STATES_RU, **VARIANTS_RU}.items()}


def state_code(name: str | None) -> str | None:
    """«Техас» -> «TX»; unknown or empty -> None."""
    if not name:
        return None
    return _LOOKUP.get(_norm(name))

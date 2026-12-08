"""Deterministic parser of FoxCars lot posts and digest posts (pure functions, no I/O).

Rule from the data contract: values only from the post text. Anything not recognised becomes
``None`` plus a flag; nothing is guessed. ``observed`` keeps the raw variants for the report.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from .classify import CHANNEL_LINK_RE, entity_text
from .states import state_code

# --------------------------------------------------------------------------- vocabularies

#: Makes of more than one word (checked first, longest first). Hyphenated ones are one token
#: but are listed too, so the list doubles as documentation.
MULTIWORD_MAKES: tuple[str, ...] = (
    "ALFA ROMEO",
    "AM GENERAL",
    "ASTON MARTIN",
    "LAND ROVER",
    "MERCEDES BENZ",
    "ROLLS ROYCE",
    "LUCID MOTORS",
    "HARLEY DAVIDSON",
    "MERCEDES-BENZ",
    "ROLLS-ROYCE",
    "HARLEY-DAVIDSON",
)

#: Known makes (US market). A make outside this set is flagged ``make_unknown`` (not changed).
KNOWN_MAKES: frozenset[str] = frozenset(
    {
        "ACURA", "ALFA ROMEO", "AM GENERAL", "ASTON MARTIN", "AUDI", "BENTLEY", "BMW", "BUICK",
        "BYD", "CADILLAC", "CHEVROLET", "CHRYSLER", "DODGE", "FERRARI", "FIAT", "FISKER", "FORD",
        "FREIGHTLINER", "GENESIS", "GMC", "HARLEY-DAVIDSON", "HONDA", "HUMMER", "HYUNDAI",
        "INFINITI", "INTERNATIONAL", "ISUZU", "JAGUAR", "JEEP", "KARMA", "KIA", "LAMBORGHINI",
        "LAND ROVER", "LEXUS", "LINCOLN", "LOTUS", "LUCID", "MASERATI", "MAYBACH", "MAZDA",
        "MCLAREN", "MERCEDES-BENZ", "MERCURY", "MINI", "MITSUBISHI", "NISSAN", "OLDSMOBILE",
        "POLESTAR", "PONTIAC", "PORSCHE", "RAM", "RIVIAN", "ROLLS-ROYCE", "SAAB", "SATURN",
        "SCION", "SMART", "SUBARU", "SUZUKI", "TESLA", "TOYOTA", "VINFAST", "VOLKSWAGEN",
        "VOLVO",
    }
)

MONTHS_GEN: dict[str, int] = {
    "января": 1, "февраля": 2, "марта": 3, "апреля": 4, "мая": 5, "июня": 6,
    "июля": 7, "августа": 8, "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12,
}

FUEL: dict[str, str] = {
    "бензин": "gasoline",
    "дизель": "diesel",
    "гибрид": "hybrid",
    "плагин-гибрид": "plugin_hybrid",
    "подключаемый гибрид": "plugin_hybrid",
    "электро": "electric",
    "электричество": "electric",
    "электромобиль": "electric",
    "бензин/e85": "flex",  # E85 flex-fuel vehicle
    "flex": "flex",
    "другое топливо": "other",
}
TRANSMISSION: dict[str, str | None] = {
    "автомат": "automatic",
    "механика": "manual",
    "вариатор": "cvt",
    "робот": "other",
    "кпп не указана": None,
}
DRIVE: dict[str, str] = {
    "полный привод": "awd",
    "передний привод": "fwd",
    "задний привод": "rwd",
    "4wd": "4wd",
    "полный привод 4wd": "4wd",
    "подключаемый полный привод": "4wd",
}
RUN_DRIVE: dict[str, str] = {
    "заводится и передвигается": "runs_drives",
    "заводится и едет": "runs_drives",
    "заводится": "starts",
    "заводится, но не передвигается": "starts",
    "заводится, не передвигается": "starts",
    "не заводится": "no_start",
    "не проверялось": "unknown",
    "не проверено": "unknown",
    "неизвестно": "unknown",
    "состояние неизвестно": "unknown",
}
KEYS: dict[str, bool] = {
    "ключ есть": True,
    "ключи есть": True,
    "ключа нет": False,
    "ключей нет": False,
    "ключ отсутствует": False,
    "без ключа": False,
}
#: airbags line -> (airbags_deployed, flag)
AIRBAGS: dict[str, tuple[bool | None, str | None]] = {
    "подушки безопасности целы": (False, None),
    "подушки безопасности сработали": (True, None),
    "состояние подушек не указано": (None, "airbags_not_specified"),
    "подушки безопасности отсутствуют": (None, "airbags_absent"),
}

KEY_PRICE = "Цена аукциона (Buy Now)"
KEY_MILEAGE = "Пробег"
KEY_TRIM = "Комплектация"
KEY_RUN = "Run & Drive"
KEY_DAMAGE = "Повреждения"
KEY_DOC = "Документ"
KEY_SELLER = "Продавец"
KEY_STATE = "Штат"
KEY_DATE = "Дата аукциона"
KEY_VIN = "VIN"
KNOWN_KEYS = (
    KEY_PRICE, KEY_MILEAGE, KEY_TRIM, KEY_RUN, KEY_DAMAGE, KEY_DOC, KEY_SELLER, KEY_STATE,
    KEY_DATE, KEY_VIN,
)
FOOTER_PREFIX = "Все доступные опции"

_SPACES = "    "
_NUM = rf"\d{{1,3}}(?:[{_SPACES}]\d{{3}})+|\d+"
_TITLE_RE = re.compile(r"^(\d{4})\s+(.+)$")
_PRICE_RE = re.compile(rf"^\$\s*({_NUM})(?:\D|$)")
_MILEAGE_RE = re.compile(
    rf"^(?P<num>{_NUM}|Н/Д|н/д)\s+мил\w*\s*(?:\((?P<note>[^)]*)\)|,\s*(?P<note2>[^.]+))?\s*\.?$"
)
_VOLUME_RE = re.compile(r"^(\d+(?:[.,]\d+)?)\s*л(?:\s+турбо)?$")
_POWER_RE = re.compile(r"^(\d+)\s*л\.\s*с\.?$")
_DOC_RE = re.compile(
    r"^(?P<type>[A-Z0-9][A-Z0-9 \-/%&.,'#]*?)\s*\((?P<state>[A-Za-z][A-Za-z .\-']*)\)"
    r"\s*(?:;\s*(?P<note>.+?))?\s*\.?$"
)
_DATE_RE = re.compile(r"^(\d{1,2})\s+([а-яё]+)\s+(\d{4})\s*(?:г\.?)?\s*\.?$", re.IGNORECASE)
_VIN_RE = re.compile(r"^[A-HJ-NPR-Z0-9*]{17}$")
_KEY_LINE_RE = re.compile(r"^([^:]{1,60}):\s*(.*)$")


def _int(num: str) -> int:
    return int(re.sub(rf"[{_SPACES}]", "", num))


def _strip_dot(value: str) -> str:
    value = value.strip()
    return value[:-1].rstrip() if value.endswith(".") else value


def _norm(token: str) -> str:
    token = token.strip().rstrip(".").strip().lower().replace("ё", "е")
    token = re.sub(r"\s*/\s*", "/", token)
    return re.sub(r"\s+", " ", token)


# --------------------------------------------------------------------------- lot parsing


@dataclass(slots=True)
class LotParse:
    fields: dict[str, Any]
    flags: list[str] = field(default_factory=list)
    #: field -> raw strings as seen (for the report: «all variants met»)
    observed: dict[str, list[str]] = field(default_factory=dict)
    #: (type, line) for lines or values that were not recognised
    unknown: list[tuple[str, str]] = field(default_factory=list)

    def flag(self, name: str) -> None:
        if name not in self.flags:
            self.flags.append(name)

    def see(self, key: str, value: str) -> None:
        self.observed.setdefault(key, []).append(value)


def split_make_model(rest: str) -> tuple[str | None, str]:
    """``"LAND ROVER RANGE ROVER SPORT HSE"`` -> ``("LAND ROVER", "RANGE ROVER SPORT HSE")``."""
    upper = rest.upper()
    for make in sorted(MULTIWORD_MAKES, key=len, reverse=True):
        if upper == make or upper.startswith(make + " "):
            canonical = make.replace("MERCEDES BENZ", "MERCEDES-BENZ").replace(
                "ROLLS ROYCE", "ROLLS-ROYCE"
            ).replace("HARLEY DAVIDSON", "HARLEY-DAVIDSON").replace("LUCID MOTORS", "LUCID")
            return canonical, rest[len(make) :].strip()
    parts = rest.split(None, 1)
    if not parts:
        return None, ""
    return parts[0].upper(), parts[1].strip() if len(parts) > 1 else ""


def parse_engine_line(line: str, res: LotParse) -> None:
    f = res.fields
    f["turbo"] = "турбо" in line.lower()
    tokens = [t for t in (x.strip() for x in _strip_dot(line).split("·")) if t]
    for token in tokens:
        norm = _norm(token)
        if m := _VOLUME_RE.match(token):
            f["engine_l"] = float(m.group(1).replace(",", "."))
        elif m := _POWER_RE.match(token):
            f["power_hp"] = int(m.group(1))
        elif norm in FUEL:
            res.see("fuel", token)
            f["fuel"] = FUEL[norm]
        elif norm in TRANSMISSION:
            res.see("transmission", token)
            f["transmission"] = TRANSMISSION[norm]
            if TRANSMISSION[norm] is None:
                res.flag("transmission_not_specified")
        elif norm in DRIVE:
            res.see("drive", token)
            f["drive"] = DRIVE[norm]
        else:
            res.see("engine_token_unknown", token)
            res.unknown.append(("токен строки двигателя", token))
            res.flag("engine_token_unknown")
    if f["fuel"] is None:
        res.flag("fuel_missing")
    if f["transmission"] is None and "transmission_not_specified" not in res.flags:
        res.flag("transmission_missing")
    if f["drive"] is None:
        res.flag("drive_missing")
    if f["engine_l"] is None and f["fuel"] != "electric":
        res.flag("engine_volume_missing")
    if f["power_hp"] is None:
        res.flag("power_missing")


def parse_run_drive(value: str, res: LotParse) -> None:
    f = res.fields
    f["run_drive_text"] = value.strip()
    for sentence in (s.strip() for s in re.split(r"\.\s*", value) if s.strip()):
        norm = _norm(sentence)
        if norm in KEYS:
            f["keys"] = KEYS[norm]
            res.see("keys", sentence)
        elif norm in RUN_DRIVE:
            f["run_drive"] = RUN_DRIVE[norm]
            res.see("run_drive", sentence)
        else:
            res.see("run_drive_unknown", sentence)
            res.unknown.append(("фраза в Run & Drive", sentence))
    if f["run_drive"] is None:
        res.flag("run_drive_unknown")
    if f["keys"] is None:
        res.flag("keys_unknown")


def parse_document(value: str, res: LotParse) -> None:
    f = res.fields
    m = _DOC_RE.match(value.strip())
    if not m:
        res.flag("doc_unparsed")
        res.unknown.append(("Документ", value))
        return
    f["title_type"] = m.group("type").strip()
    f["title_state"] = m.group("state").strip()
    f["title_note"] = m.group("note").strip() if m.group("note") else None
    res.see("title_type", f["title_type"])
    res.see("title_state", f["title_state"])
    if f["title_note"]:
        res.see("title_note", f["title_note"])


def parse_auction_date(value: str) -> str | None:
    m = _DATE_RE.match(value.strip())
    if not m:
        return None
    month = MONTHS_GEN.get(m.group(2).lower().replace("ё", "е"))
    if month is None:
        return None
    try:
        return date(int(m.group(3)), month, int(m.group(1))).isoformat()
    except ValueError:
        return None


def empty_fields() -> dict[str, Any]:
    return {
        "title": None, "year": None, "make": None, "model": None, "trim": None,
        "price_usd": None, "mileage_mi": None, "mileage_actual": None,
        "engine_l": None, "turbo": None, "power_hp": None, "fuel": None, "transmission": None,
        "drive": None, "run_drive": None, "run_drive_text": None, "keys": None,
        "airbags_deployed": None, "damage": [], "title_type": None, "title_state": None,
        "title_note": None, "seller": None, "state": None, "state_code": None,
        "auction_date": None, "vin_masked": None,
    }


def parse_lot(text: str) -> LotParse:
    """Parse one lot post into contract fields (+ flags, observed variants, unknown lines)."""
    res = LotParse(fields=empty_fields())
    f = res.fields
    lines = text.replace("\r\n", "\n").split("\n")
    title = lines[0].strip()
    f["title"] = title
    keyed: dict[str, str] = {}
    engine_line: str | None = None
    airbags_line: str | None = None

    for raw in lines[1:]:
        line = raw.strip()
        if not line or line.startswith(FOOTER_PREFIX):
            continue
        km = _KEY_LINE_RE.match(line)
        if km and km.group(1).strip() in KNOWN_KEYS:
            key = km.group(1).strip()
            if key in keyed:
                res.flag("duplicate_line")
                res.unknown.append(("повтор строки", line))
                continue
            keyed[key] = km.group(2).strip()
            continue
        norm = _norm(line)
        if norm in AIRBAGS or norm.startswith(("подушки безопасности", "состояние подушек")):
            if airbags_line is None:
                airbags_line = line
                continue
        if norm in KEYS and f["keys"] is None:
            f["keys"] = KEYS[norm]
            res.see("keys", line)
            continue
        if engine_line is None and "·" in line:
            engine_line = line
            continue
        kind = km.group(1).strip() if km else " ".join(line.split()[:2])
        res.unknown.append((kind, line))
        res.flag("unknown_line")

    # title -> year / make / model / trim
    trim_raw = keyed.get(KEY_TRIM)
    if trim_raw is not None:
        f["trim"] = _strip_dot(trim_raw) or None
    if f["trim"] is None:
        res.flag("trim_missing")
    if title != title.upper():
        res.flag("title_not_uppercase")
    tm = _TITLE_RE.match(title)
    if not tm:
        res.flag("title_unparsed")
        res.unknown.append(("заголовок", title))
    else:
        f["year"] = int(tm.group(1))
        if not 1950 <= f["year"] <= date.today().year + 2:
            res.flag("year_suspicious")
        make, model_part = split_make_model(tm.group(2).strip())
        f["make"] = make
        if make is not None and make not in KNOWN_MAKES:
            res.flag("make_unknown")
        trim = f["trim"]
        if trim and model_part.upper() == trim.upper():
            model = ""
        elif trim and model_part.upper().endswith(" " + trim.upper()):
            model = model_part[: -len(trim)].strip()
        else:
            model = model_part
            if trim:
                res.flag("trim_not_in_title")
        f["model"] = model.upper() or None
        if f["model"] is None:
            res.flag("model_missing")

    # price
    if (v := keyed.get(KEY_PRICE)) is None:
        res.flag("price_missing")
    elif m := _PRICE_RE.match(v):
        f["price_usd"] = _int(m.group(1))
    else:
        res.flag("price_missing")
        res.unknown.append(("Цена", v))

    # mileage
    if (v := keyed.get(KEY_MILEAGE)) is None:
        res.flag("mileage_missing")
    elif m := _MILEAGE_RE.match(v):
        num = m.group("num")
        if num.lower() == "н/д":
            res.flag("mileage_missing")
        else:
            f["mileage_mi"] = _int(num)
        note = (m.group("note") or m.group("note2") or "").strip()
        if note:
            res.see("mileage_note", note)
            f["mileage_actual"] = _norm(note) == "фактический"
        else:
            res.flag("mileage_note_missing")
    else:
        res.flag("mileage_unparsed")
        res.unknown.append(("Пробег", v))

    # engine
    if engine_line is None:
        res.flag("engine_line_missing")
    else:
        parse_engine_line(engine_line, res)

    # run & drive / keys
    if (v := keyed.get(KEY_RUN)) is None:
        res.flag("run_drive_missing")
        if f["keys"] is None:
            res.flag("keys_unknown")
    else:
        parse_run_drive(v, res)

    # airbags
    if airbags_line is None:
        res.flag("airbags_missing")
    else:
        res.see("airbags", airbags_line)
        deployed, flag = AIRBAGS.get(_norm(airbags_line), (None, "airbags_unknown"))
        f["airbags_deployed"] = deployed
        if flag:
            res.flag(flag)
        if flag == "airbags_unknown":
            res.unknown.append(("подушки", airbags_line))

    # damage
    v = keyed.get(KEY_DAMAGE)
    parts = [p.strip() for p in _strip_dot(v).split(",")] if v else []
    f["damage"] = [p for p in parts if p]
    for p in f["damage"]:
        res.see("damage", p)
    if not f["damage"]:
        res.flag("damage_missing")

    # document
    if (v := keyed.get(KEY_DOC)) is None:
        res.flag("doc_missing")
    else:
        parse_document(v, res)

    # seller / state
    if (v := keyed.get(KEY_SELLER)) is None or not _strip_dot(v):
        res.flag("seller_missing")
    else:
        f["seller"] = _strip_dot(v)
        res.see("seller", f["seller"])
    if (v := keyed.get(KEY_STATE)) is None or not _strip_dot(v):
        res.flag("state_missing")
    else:
        f["state"] = _strip_dot(v)
        f["state_code"] = state_code(f["state"])
        res.see("state", f"{f['state']} → {f['state_code'] or '?'}")
        if f["state_code"] is None:
            res.flag("state_code_unknown")
            res.unknown.append(("Штат", f["state"]))

    # auction date
    if (v := keyed.get(KEY_DATE)) is None:
        res.flag("auction_date_missing")
    else:
        f["auction_date"] = parse_auction_date(v)
        if f["auction_date"] is None:
            res.flag("auction_date_unparsed")
            res.unknown.append(("Дата аукциона", v))

    # VIN
    if (v := keyed.get(KEY_VIN)) is None or not v.strip():
        res.flag("vin_missing")
    else:
        f["vin_masked"] = v.strip().rstrip(".")
        if not _VIN_RE.match(f["vin_masked"]):
            res.flag("vin_format")
    return res


# --------------------------------------------------------------------------- digests


@dataclass(frozen=True, slots=True)
class DigestEntry:
    post_id: int
    make: str | None
    title: str
    price_usd: int | None
    digest_post: int


def parse_digest(post_id: int, text: str, entities: list[dict[str, Any]]) -> list[DigestEntry]:
    """Digest = bold make headings, then «[<title>](t.me/FoxCars_katalog/<id>)» + bold «$price»."""
    marks: list[tuple[int, str, str, str | None]] = []  # (offset, kind, text, url)
    for e in entities:
        t = entity_text(text, e["offset"], e["length"]).strip()
        if e["type"] == "bold":
            marks.append((e["offset"], "price" if t.startswith("$") else "heading", t, None))
        elif e["type"] == "text_url" and CHANNEL_LINK_RE.search(e.get("url") or ""):
            marks.append((e["offset"], "link", t, e["url"]))
    marks.sort(key=lambda m: (m[0], m[1] != "heading"))
    out: list[DigestEntry] = []
    heading: str | None = None
    for i, (_, kind, t, url) in enumerate(marks):
        if kind == "heading":
            heading = t.upper()
        elif kind == "link":
            lot_id = int(CHANNEL_LINK_RE.search(url or "").group(1))  # type: ignore[union-attr]
            price = None
            for _, kind2, t2, _ in marks[i + 1 :]:
                if kind2 == "link":
                    break
                if kind2 == "price":
                    pm = _PRICE_RE.match(t2)
                    price = _int(pm.group(1)) if pm else None
                    break
            out.append(DigestEntry(lot_id, heading, t, price, post_id))
    return out

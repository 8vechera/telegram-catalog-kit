"""``vin`` step: body type from the partial VIN via NHTSA vPIC (free public US-government API, no key).

Lot posts carry no body type, but the first 11 VIN characters are public (WMI + VDS + check digit +
model year + plant) — enough for vPIC to decode the body class. Results are cached in
``_import/vpic.json`` keyed by ``<VIN11>|<year>``; ``parse`` reads only the cache (works offline).
This is the one field in ``cars.json`` that does not come from the post text (see DATA-CONTRACT.md).
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime
from typing import Any

from .parse import parse_lot
from .paths import ImportLayout, read_jsonl, write_json_atomic

API = "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVINValuesBatch/"
BATCH = 50  # vPIC limit per batch request
PAUSE_S = 1.0
RETRIES = 3
TIMEOUT_S = 60
USER_AGENT = "catalog-kit-import/0.1"
KEEP = ("Make", "Model", "ModelYear", "BodyClass", "DriveType", "Doors", "VehicleType", "Trim", "Series")

BODIES = (
    "sedan", "hatchback", "wagon", "crossover", "offroad", "coupe", "convertible", "pickup", "minivan", "van",
    "other",
)

# vPIC BodyClass -> our enum; first match wins (order matters: «Minivan» before «Van»,
# «Sport Utility Truck» before «Sport Utility», «Convertible» before «Coupe»).
# vPIC не отличает кроссовер от внедорожника: всё «SUV» сначала crossover, offroad — по OFFROAD_MODELS.
_BODY_RULES: tuple[tuple[str, str], ...] = (
    ("minivan", "minivan"),
    ("sport utility truck", "pickup"),
    ("pickup", "pickup"),
    ("crossover", "crossover"),
    ("sport utility", "crossover"),
    ("convertible", "convertible"),
    ("cabriolet", "convertible"),
    ("roadster", "convertible"),
    ("coupe", "coupe"),
    ("hatchback", "hatchback"),
    ("liftback", "hatchback"),
    ("wagon", "wagon"),
    ("sedan", "sedan"),
    ("van", "van"),
)

# Crossovers that manufacturers code in the VIN as passenger cars (US CAFE classes), so vPIC answers
# «Hatchback» / «Wagon». Checked by hand against the 29.11 batch: Rogue Sport → Hatchback (8 lots),
# Lexus UX / Infiniti QX50 2017 / Crown Signia → Wagon (5 lots). Match: make + model prefix.
CROSSOVER_MODELS: tuple[tuple[str, str], ...] = (
    ("NISSAN", "ROGUE SPORT"),
    ("LEXUS", "UX"),
    ("INFINITI", "QX"),
    ("TOYOTA", "CROWN SIGNIA"),
)

# Внедорожник (offroad) = рамная конструкция + классические внедорожники Land Rover на несущем кузове
# (решено на ревью 01.12: «кроссовер и внедорожник отдельно»). Всё прочее «SUV» — кроссовер.
# Модель совпадает, если равна имени или начинается с «имя » (WRANGLER UNLIMITED, GX 460);
# OFFROAD_EXCEPT — кроссоверы с тем же началом имени.
OFFROAD_MODELS: dict[str, tuple[str, ...]] = {
    # рамные
    "CADILLAC": ("ESCALADE",),
    "CHEVROLET": ("TAHOE", "SUBURBAN"),
    "FORD": ("BRONCO", "EXPEDITION"),
    "GMC": ("YUKON",),
    "INFINITI": ("QX80", "QX56"),
    "JEEP": ("WRANGLER", "WAGONEER", "GRAND WAGONEER"),
    "LEXUS": ("GX", "LX"),
    "LINCOLN": ("NAVIGATOR",),
    "MERCEDES-BENZ": ("G", "AMG G"),
    "NISSAN": ("ARMADA", "XTERRA"),
    "TOYOTA": ("4RUNNER", "SEQUOIA", "LAND CRUISER", "FJ CRUISER"),
    # несущий кузов, но внедорожный класс
    "LAND ROVER": ("DEFENDER", "DISCOVERY", "RANGE ROVER"),
}
# И кроссовер, и внедорожник (решено на ревью 01.12): в фильтре находятся по обоим пунктам.
CROSSOVER_AND_OFFROAD: dict[str, tuple[str, ...]] = {
    "JEEP": ("GRAND CHEROKEE",),
}
OFFROAD_EXCEPT: dict[str, tuple[str, ...]] = {
    "FORD": ("BRONCO SPORT",),
    "JEEP": ("WAGONEER S",),
    "LAND ROVER": ("DISCOVERY SPORT", "RANGE ROVER EVOQUE", "RANGE ROVER VELAR"),
}

MIN_PREFIX = 11


def vin_key(vin_masked: str | None, year: int | None) -> str | None:
    """Cache key ``<first 11 VIN chars>|<year>``; None when the visible part is too short."""
    if not vin_masked or year is None:
        return None
    prefix = vin_masked.split("*", 1)[0].strip().upper()
    if len(prefix) < MIN_PREFIX:
        return None
    return f"{prefix[:MIN_PREFIX]}|{year}"


def body_from_class(body_class: str | None) -> str | None:
    """vPIC ``BodyClass`` -> ``BODIES`` value; empty -> None (unknown), unrecognised -> ``other``."""
    if not body_class or not body_class.strip():
        return None
    s = body_class.lower()
    for needle, body in _BODY_RULES:
        if needle in s:
            return body
    return "other"


def _norm_make(make: str | None) -> str:
    return "".join(ch for ch in (make or "").upper() if ch.isalnum())


def is_known_crossover(make: str | None, model: str | None) -> bool:
    m, md = (make or "").upper(), (model or "").upper()
    return any(m == mk and md.startswith(prefix) for mk, prefix in CROSSOVER_MODELS)


def _model_is(model: str, names: tuple[str, ...]) -> bool:
    return any(model == n or model.startswith(n + " ") for n in names)


def is_offroad(make: str | None, model: str | None) -> bool:
    m, md = (make or "").upper(), " ".join((model or "").upper().split())
    return _model_is(md, OFFROAD_MODELS.get(m, ())) and not _model_is(md, OFFROAD_EXCEPT.get(m, ()))


def is_crossover_and_offroad(make: str | None, model: str | None) -> bool:
    m, md = (make or "").upper(), " ".join((model or "").upper().split())
    return _model_is(md, CROSSOVER_AND_OFFROAD.get(m, ()))


def body_for(
    entry: dict[str, Any] | None, make: str | None, model: str | None = None
) -> tuple[list[str], list[str]]:
    """Body types + flags for one lot from its cached vPIC entry (None = no VIN / not decoded yet).

    Обычно один тип; Grand Cherokee — два (кроссовер и внедорожник). Неизвестно → [] + ``body_unknown``.
    """
    if entry is None:
        return [], ["body_unknown"]
    flags: list[str] = []
    body = body_from_class(entry.get("BodyClass"))
    if body in ("hatchback", "wagon", "sedan") and is_known_crossover(make, model):
        body = "crossover"
    if body == "crossover" and is_offroad(make, model):
        body = "offroad"
    bodies: list[str] = [] if body is None else [body]
    if body == "crossover" and is_crossover_and_offroad(make, model):
        bodies.append("offroad")
    if body is None:
        flags.append("body_unknown")
    vin_make = entry.get("Make")
    if vin_make and make and _norm_make(vin_make) != _norm_make(make):
        flags.append("vin_make_mismatch")
    return bodies, flags


def load_cache(layout: ImportLayout) -> dict[str, dict[str, Any]]:
    if not layout.vpic.is_file():
        return {}
    data = json.loads(layout.vpic.read_text(encoding="utf-8"))
    results: dict[str, dict[str, Any]] = data.get("results", {})
    return results


def _fetch_batch(keys: list[str]) -> list[dict[str, Any]]:
    payload = ";".join(f"{k.split('|')[0]}******,{k.split('|')[1]}" for k in keys)
    body = urllib.parse.urlencode({"format": "json", "data": payload}).encode("ascii")
    req = urllib.request.Request(API, data=body, headers={"User-Agent": USER_AGENT})
    last: Exception | None = None
    for attempt in range(RETRIES):
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
                results: list[dict[str, Any]] = json.load(resp)["Results"]
                return results
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, KeyError) as exc:
            last = exc
            time.sleep(2 ** (attempt + 1))
    raise RuntimeError(f"vPIC не ответил после {RETRIES} попыток: {last}")


def lot_keys(layout: ImportLayout) -> dict[int, str | None]:
    """post_id -> cache key for every lot post in raw_posts.jsonl."""
    out: dict[int, str | None] = {}
    for row in read_jsonl(layout.raw_posts):
        if row["kind"] != "lot":
            continue
        f = parse_lot(row["text"]).fields
        out[row["post_id"]] = vin_key(f.get("vin_masked"), f.get("year"))
    return out


def run_vin(layout: ImportLayout, *, refresh: bool = False) -> dict[str, dict[str, Any]]:
    cache = {} if refresh else load_cache(layout)
    keys = lot_keys(layout)
    wanted = sorted({k for k in keys.values() if k})
    missing = [k for k in wanted if k not in cache]
    no_vin = sum(1 for k in keys.values() if k is None)
    print(f"vin: лотов {len(keys)}, ключей {len(wanted)}, в кэше {len(wanted) - len(missing)}, "
          f"запросить {len(missing)}, без VIN {no_vin}")
    for i in range(0, len(missing), BATCH):
        chunk = missing[i : i + BATCH]
        results = _fetch_batch(chunk)
        if len(results) != len(chunk):
            raise RuntimeError(f"vPIC вернул {len(results)} строк на {len(chunk)} VIN")
        for key, res in zip(chunk, results, strict=True):
            if not str(res.get("VIN") or "").upper().startswith(key.split("|")[0]):
                raise RuntimeError(f"vPIC: порядок ответа не совпал ({key} / {res.get('VIN')})")
            cache[key] = {k: (res.get(k) or None) for k in KEEP}
        write_json_atomic(layout.vpic, {
            "api": API,
            "fetched_at": datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
            "results": cache,
        })
        print(f"  vPIC: {min(i + BATCH, len(missing))}/{len(missing)}")
        if i + BATCH < len(missing):
            time.sleep(PAUSE_S)
    return cache

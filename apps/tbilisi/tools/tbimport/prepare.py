"""``prepare``: ``lots.json`` + ``translations.json`` + post photos → ``listings.json`` (frontend rows), ``sources.json``
(private source info for ``push``), ``photos/<id>/NN-{400,1080}.webp`` and ``prepare_report.md``.

Offline except one case: a short Google Maps link (maps.app.goo.gl) is resolved over HTTP (cached in
``maplinks.json``; ``--no-resolve`` skips it). Contacts never reach the output: every string is checked for
@usernames, links, hashtags, phone numbers, emojis and the channel's own names (from ``channel/meta.json``).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from . import facts, gmaps
from .districts import BY_SLUG, District, UnknownDistrict, district_rows, resolve_district
from .paths import ImportLayout, read_json, write_json_atomic, write_text_atomic
from .photos import PhotoError, convert
from .schema import (
    LANGS, LISTING_COLUMNS, LISTING_SELECT, PHOTOS_EMBED, PRECISIONS, SOURCE_URL_RE, validate_district,
    validate_listing, validate_source,
)

SCHEMA_VERSION = 1
#: free-text fields (i18n objects) — the only place a contact could slip in; all other fields are typed
TEXT_FIELDS = ("address", "description")


class PrepareError(RuntimeError):
    pass


# ── contact guard ──────────────────────────────────────────────────────────────────────────────────────
GENERIC_LEAKS = (
    (re.compile(r"@[A-Za-z0-9_]{3,}"), "@username"),
    (re.compile(r"(?:t|telegram)\.me/", re.IGNORECASE), "ссылка Telegram"),
    (re.compile(r"https?://|www\.", re.IGNORECASE), "ссылка"),
    (re.compile(r"#"), "хэштег"),
    (re.compile(r"\+?\d[\d\s()\-]{7,}\d"), "похоже на телефон"),
    (re.compile("[\U0001F000-\U0001FAFF☀-➿⬀-⯿️‍]"), "эмодзи"),
)


def channel_names(layout: ImportLayout) -> list[str]:
    """Usernames of the channel and its managers (from the git-ignored meta.json; never hard-coded in the repo)."""
    if not layout.channel_meta.is_file():
        return []
    meta = read_json(layout.channel_meta)
    names = []
    for key in ("username", "contact_in_description", "contact_in_posts"):
        v = meta.get(key)
        if isinstance(v, str) and len(v.strip().lstrip("@")) >= 4:
            names.append(v.strip().lstrip("@"))
    return names


def _strings(obj: Any, where: str = "") -> Iterator[tuple[str, str]]:
    if isinstance(obj, str):
        yield where, obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from _strings(v, f"{where}.{k}" if where else str(k))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from _strings(v, f"{where}[{i}]")


def find_leaks(obj: Any, names: list[str]) -> list[str]:
    out = []
    for where, s in _strings(obj):
        for rx, what in GENERIC_LEAKS:
            if rx.search(s):
                out.append(f"{where}: {what}")
        low = s.lower()
        out += [f"{where}: имя канала/менеджера" for n in names if n.lower() in low]
    return out


# ── pieces ─────────────────────────────────────────────────────────────────────────────────────────────
def iso_utc(value: str) -> str:
    """``2026-11-18T13:18:23Z`` → ``2026-11-18T13:18:23+00:00`` (the form PostgREST returns timestamptz in)."""
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError(f"дата без часового пояса: {value!r}")
    return dt.astimezone(timezone.utc).isoformat()


def clean_address_ru(street: str | None) -> tuple[str | None, list[str]]:
    notes = []
    if not street:
        return None, notes
    s = re.sub(r"\s+", " ", street).strip()
    if re.search(r"\s0$", s):
        s = s[:-2].rstrip()
        notes.append("номер дома «0» (заглушка канала) убран")
    if re.search(r"[Ⴀ-ჿ]", s):
        notes.append("в адресе грузинская буква (номер дома вроде «5ა»)")
    return s, notes


@dataclass
class Located:
    lat: float
    lng: float
    precision: str
    radius_m: int | None
    how: str

    def columns(self) -> dict[str, Any]:
        return {"lat": round(self.lat, 6), "lng": round(self.lng, 6), "location_precision": self.precision,
                "location_radius_m": self.radius_m}


def locate(lot: dict[str, Any], district: District, manual: dict[str, Any] | None, cache: dict[str, str],
           *, resolve: bool, fetch: gmaps.Fetcher) -> Located:
    if manual:
        prec = manual.get("precision", "exact")
        if prec not in PRECISIONS:
            raise PrepareError(f"location.precision {prec!r}")
        radius = manual.get("radius_m", 300) if prec == "approximate" else None
        # note — откуда точка (например, «геокодинг OSM Nominatim: дом найден»), попадает в prepare_report.md
        note = str(manual.get("note") or "").strip()
        how = "вручную (translations.json)" + (f": {note}" if note else "")
        return Located(float(manual["lat"]), float(manual["lng"]), prec, radius, how)
    url = lot.get("map_url") or ""
    full: str | None = url
    how_link = ""
    if url and gmaps.is_short_link(url):
        if url in cache:
            full = cache[url]
        elif resolve:
            full = gmaps.resolve_short_link(url, fetch)
            if full:
                cache[url] = full
        else:
            full = None
        how_link = "короткая ссылка → " if full else "короткая ссылка не раскрыта → "
    c = gmaps.coords_from_url(full) if full else None
    if c and c.exact:
        return Located(c.lat, c.lng, "exact", None, how_link + "точка из ссылки")
    if c:
        return Located(c.lat, c.lng, "approximate", gmaps.VIEW_RADIUS_M, how_link + "центр карты из ссылки")
    if full and gmaps.search_text(full):
        why = "ссылка — текстовый поиск, координат в ней нет"
    elif not url:
        why = "ссылки на карту нет"
    else:
        why = how_link + "координаты в ссылке не найдены"
    return Located(district.lat, district.lng, "approximate", district.radius_m,
                   f"{why} → центр района «{district.ru}», круг {district.radius_m} м")


@dataclass
class Built:
    row: dict[str, Any]
    source: dict[str, Any]
    notes: list[str] = field(default_factory=list)
    location_how: str = ""


def build_listing(lot: dict[str, Any], tr: dict[str, Any], district: District, located: Located,
                  photos: list[dict[str, Any]]) -> Built:
    lid = int(lot["object_id"])
    deal = facts.deal_type(lot.get("deal"))
    addr_ru, notes = clean_address_ru(lot.get("street_or_landmark"))
    tr_addr = tr.get("address") or {}
    if tr_addr.get("ru"):
        if tr_addr["ru"] != addr_ru:
            notes.append("адрес ru — из translations.json")
        addr_ru = tr_addr["ru"]
    address = {"ru": addr_ru, "en": tr_addr.get("en"), "ka": tr_addr.get("ka")}
    description = {lang: (tr.get("description") or {}).get(lang) for lang in LANGS}
    floor = facts.positive_int(lot.get("floor"), "этаж", lo=-3, hi=100)
    floors_total = facts.positive_int(lot.get("floors_total"), "этажность", lo=1, hi=100)
    values = {
        "id": lid,
        "deal_type": deal,
        "price_usd": facts.price_usd(lot.get("price_amount"), lot.get("price_currency"), lot.get("price_period"), deal),
        "bedrooms": facts.positive_int(lot.get("bedrooms"), "спальни", required=True, lo=0, hi=20),
        "area_m2": facts.area_m2(lot.get("area_m2")),
        "floor": floor,
        "floors_total": floors_total,
        "district": district.slug,
        "address": address,
        **located.columns(),
        "renovation": facts.renovation(lot.get("renovation")),
        "new_building": facts.new_building(lot.get("building_type")),
        "pets_allowed": facts.pets_allowed(lot.get("pets_allowed")),
        "parking": facts.parking(lot.get("parking")),
        "min_term_months": facts.min_term_months(lot.get("min_term")),
        "commission_pct": facts.commission_pct(lot.get("commission")),
        "description": description,
        "listed_at": iso_utc(lot["date"]),
    }
    row = {k: values[k] for k in LISTING_COLUMNS}
    row[PHOTOS_EMBED] = photos
    url = lot.get("url") or ""
    if not SOURCE_URL_RE.match(url):
        raise PrepareError(f"ссылка на пост {url!r} не вида https://t.me/<канал>/<id>")
    source = {"source_post_id": int(lot["message_id"]), "source_date": iso_utc(lot["date"]), "source_url": url}
    return Built(row, source, notes, located.how)


def photo_rows(layout: ImportLayout, lot: dict[str, Any], lid: int, *, force: bool) -> tuple[list[dict[str, Any]], int]:
    rows, reused = [], 0
    for position, rel in enumerate(lot.get("photos") or []):
        src = (layout.root / rel).resolve()
        if not src.is_relative_to(layout.root.resolve()):
            raise PrepareError(f"фото вне _import: {rel!r}")
        nn = f"{position + 1:02d}"
        info = convert(src, layout.photos_dir / str(lid), nn, force=force)
        reused += info["reused"]
        rows.append({"position": position, "path": f"{lid}/{nn}", "w": info["w"], "h": info["h"]})
    return rows, reused


def todo_entry(lot: dict[str, Any]) -> dict[str, Any]:
    addr_ru, _ = clean_address_ru(lot.get("street_or_landmark"))
    return {"address": {"ru": addr_ru, "en": "", "ka": ""}, "description": {"ru": "", "en": "", "ka": ""}}


# ── main step ──────────────────────────────────────────────────────────────────────────────────────────
def run_prepare(layout: ImportLayout, *, force_photos: bool = False, resolve_links: bool = True,
                fetch: gmaps.Fetcher = gmaps.fetch_location_header) -> dict[str, Any]:
    if not layout.lots.is_file():
        raise PrepareError(f"нет {layout.lots}")
    lots: list[dict[str, Any]] = read_json(layout.lots)
    if not layout.translations.is_file():
        write_json_atomic(layout.translations_todo, {"listings": {str(l["object_id"]): todo_entry(l) for l in lots}})
        raise PrepareError(f"нет {layout.translations.name}: заготовка — {layout.translations_todo.name}")
    translations: dict[str, Any] = read_json(layout.translations).get("listings", {})
    missing = [str(l["object_id"]) for l in lots if str(l["object_id"]) not in translations]
    if missing:
        write_json_atomic(layout.translations_todo,
                          {"listings": {str(l["object_id"]): todo_entry(l) for l in lots if str(l["object_id"]) in missing}})
        raise PrepareError(f"нет перевода для {', '.join(missing)}: заготовка — {layout.translations_todo.name}")

    cache: dict[str, str] = read_json(layout.maplinks) if layout.maplinks.is_file() else {}
    names = channel_names(layout)
    errors: list[str] = []
    built: list[Built] = []
    photos_total = photos_reused = 0
    seen_ids: set[int] = set()
    for lot in lots:
        tag = f"#{lot.get('object_id')} (пост {lot.get('message_id')})"
        try:
            lid = int(lot["object_id"])
            if lid in seen_ids:
                raise PrepareError("номер объекта повторяется")
            seen_ids.add(lid)
            tr = translations[str(lid)]
            district = resolve_district(lot.get("district_tag"), lot.get("district"))
            located = locate(lot, district, tr.get("location"), cache, resolve=resolve_links, fetch=fetch)
            photos, reused = photo_rows(layout, lot, lid, force=force_photos)
            photos_total += len(photos)
            photos_reused += reused
            b = build_listing(lot, tr, district, located, photos)
        except (KeyError, ValueError, facts.FactError, UnknownDistrict, PhotoError, PrepareError) as exc:
            errors.append(f"{tag}: {exc}")
            continue
        problems = validate_listing(b.row, frozenset(BY_SLUG)) + validate_source(b.source)
        problems += find_leaks({k: b.row[k] for k in TEXT_FIELDS}, names)
        if problems:
            errors.append(f"{tag}: " + "; ".join(problems))
            continue
        built.append(b)

    districts = district_rows()
    for d in districts:
        errors += [f"район {d['slug']}: {p}" for p in validate_district(d) + find_leaks(d["name"], names)]
    if cache:
        write_json_atomic(layout.maplinks, cache)
    if errors:
        raise PrepareError("ошибки — ничего не записано:\n  " + "\n  ".join(errors))

    built.sort(key=lambda b: (b.row["listed_at"], b.row["id"]), reverse=True)
    generated_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    write_json_atomic(layout.listings, {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated_at,
        "select": LISTING_SELECT,
        "listings": [b.row for b in built],
        "districts": districts,
    })
    write_json_atomic(layout.sources, {str(b.row["id"]): b.source for b in built})
    summary = {
        "listings": len(built),
        "photos": photos_total,
        "photos_reused": photos_reused,
        "exact": sum(b.row["location_precision"] == "exact" for b in built),
        "approximate": sum(b.row["location_precision"] == "approximate" for b in built),
        "notes": {b.row["id"]: b.notes for b in built if b.notes},
    }
    write_text_atomic(layout.report, render_report(built, generated_at))
    return summary


def render_report(built: list[Built], generated_at: str) -> str:
    lines = [
        f"# prepare — {generated_at}",
        "",
        f"Объявлений: {len(built)}. Файлы: `listings.json` (строки фронта), `sources.json` (источник, только для push), "
        "`photos/<id>/NN-{400,1080}.webp`.",
        "",
        "| № | район | $/мес | спальни | м² | этаж | фото | место | заметки |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for b in built:
        r = b.row
        floor = f"{r['floor']}/{r['floors_total']}" if r["floor"] is not None else "—"
        place = "точно" if r["location_precision"] == "exact" else f"примерно, {r['location_radius_m']} м"
        lines.append(
            f"| {r['id']} | {BY_SLUG[r['district']].ru} | {r['price_usd']} | {r['bedrooms']} | {r['area_m2'] or '—'} "
            f"| {floor} | {len(r[PHOTOS_EMBED])} | {place}: {b.location_how} | {'; '.join(b.notes) or ''} |"
        )
    lines += ["", "Тексты en/ka — из translations.json; грузинский перед запуском вычитывает носитель языка.", ""]
    return "\n".join(lines)

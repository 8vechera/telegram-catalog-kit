"""``parse`` step: raw_posts.jsonl + frames.json -> cars.json + parse_report.md."""

from __future__ import annotations

import collections
import json
from datetime import UTC, datetime
from typing import Any

from .paths import ImportLayout, read_jsonl, write_json_atomic, write_text_atomic
from .parse import DigestEntry, LotParse, parse_digest, parse_lot
from .vpic import body_for, load_cache, vin_key

SCHEMA_VERSION = 1
CHANNEL = "FoxCars_katalog"
EXAMPLES_PER_TYPE = 10


def digest_index(rows: list[dict[str, Any]]) -> tuple[dict[int, DigestEntry], list[str]]:
    """post_id -> digest entry; plus problems (lots listed twice with different makes)."""
    index: dict[int, DigestEntry] = {}
    problems: list[str] = []
    for row in rows:
        if row["kind"] != "digest":
            continue
        for entry in parse_digest(row["post_id"], row["text"], row.get("entities") or []):
            old = index.get(entry.post_id)
            if old and old.make != entry.make:
                problems.append(
                    f"лот {entry.post_id}: в дайджестах {old.digest_post} и {entry.digest_post} "
                    f"разные марки ({old.make} / {entry.make})"
                )
            index.setdefault(entry.post_id, entry)
    return index, problems


def media_for(layout: ImportLayout, row: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    flags: list[str] = []
    post_id = row["post_id"]
    meta = row.get("media") or {}
    video = None
    if meta.get("type") == "video":
        path = layout.video(post_id)
        if path.is_file():
            video = {
                "file": layout.rel(path),
                "duration_s": meta.get("duration"),
                "w": meta.get("w"),
                "h": meta.get("h"),
                "size_bytes": path.stat().st_size,
            }
        else:
            flags.append("video_missing")
    else:
        flags.append("no_video")
    photos: list[dict[str, Any]] = []
    frames_json = layout.photo_dir(post_id) / "frames.json"
    if frames_json.is_file():
        data = json.loads(frames_json.read_text(encoding="utf-8"))
        for p in data["photos"]:
            photos.append(
                {
                    "position": p["position"],
                    "src": f"photos/{post_id}/{p['nn']}",
                    "w": p["w"],
                    "h": p["h"],
                }
            )
        if any(not s.get("box_detected", True) for s in data.get("slides", [])):
            flags.append("photo_box_default")
    if not photos:
        flags.append("no_photos")
    return {"video": video, "photos": photos}, flags


def build_car(
    row: dict[str, Any], parsed: LotParse, digest: DigestEntry | None, media: dict[str, Any],
    media_flags: list[str], vpic: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """``vpic`` — this lot's cached NHTSA decode (``vpic.body_for``); None → body unknown + flag."""
    f = parsed.fields
    flags = list(parsed.flags)
    body, body_flags = body_for(vpic, f["make"], f["model"])
    flags.extend(body_flags)
    if digest is None:
        flags.append("make_not_in_digest")
    else:
        if digest.make is None or digest.make != f["make"]:
            flags.append("make_digest_mismatch")
        if digest.title.strip() != (f["title"] or "").strip():
            flags.append("digest_title_mismatch")
        if digest.price_usd is not None and f["price_usd"] is not None and digest.price_usd != f["price_usd"]:
            flags.append("digest_price_mismatch")
    flags.extend(media_flags)
    post_id = row["post_id"]
    return {
        "id": f"fc-{post_id}",
        "source": {
            "post_id": post_id,
            "date": row["date"],
            "edit_date": row.get("edit_date"),
            "url": f"https://t.me/{CHANNEL}/{post_id}",
        },
        **{k: f[k] for k in ("title", "year", "make", "model", "trim")},
        "body": body,
        **{k: f[k] for k in (
            "price_usd", "mileage_mi", "mileage_actual",
            "engine_l", "turbo", "power_hp", "fuel", "transmission", "drive", "run_drive",
            "run_drive_text", "keys", "airbags_deployed", "damage", "title_type", "title_state",
            "title_note", "seller", "state", "state_code", "auction_date", "vin_masked",
        )},
        "media": media,
        "flags": flags,
        "raw_text": row["text"],
    }


def skip_reason(row: dict[str, Any]) -> str:
    if row["kind"] == "digest":
        return "digest post"
    if not row["text"].strip():
        media = (row.get("media") or {}).get("type")
        return f"no text ({media})" if media else "empty"
    return "not a lot post"


def run_parse(layout: ImportLayout) -> dict[str, Any]:
    rows = read_jsonl(layout.raw_posts)
    index, digest_problems = digest_index(rows)
    cars: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    parses: list[tuple[dict[str, Any], LotParse]] = []
    vpic_cache = load_cache(layout)
    if not vpic_cache:
        print("parse: кэша vpic.json нет — кузов у всех null (запустите шаг `vin`)")
    for row in sorted(rows, key=lambda r: r["post_id"]):
        if row["kind"] != "lot":
            skipped.append({"post_id": row["post_id"], "reason": skip_reason(row)})
            continue
        parsed = parse_lot(row["text"])
        media, media_flags = media_for(layout, row)
        key = vin_key(parsed.fields["vin_masked"], parsed.fields["year"])
        vpic = vpic_cache.get(key) if key else None
        cars.append(build_car(row, parsed, index.get(row["post_id"]), media, media_flags, vpic))
        parses.append((row, parsed))
    lot_ids = {c["source"]["post_id"] for c in cars}
    digest_orphans = sorted(pid for pid in index if pid not in lot_ids)
    ids = [r["post_id"] for r in rows]
    doc = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "source": {"channel": CHANNEL, "from_post": min(ids), "to_post": max(ids)},
        "cars": cars,
        "skipped": skipped,
    }
    write_json_atomic(layout.cars, doc)
    report = render_report(doc, parses, index, digest_problems, digest_orphans)
    write_text_atomic(layout.parse_report, report)
    flags = collections.Counter(fl for c in cars for fl in c["flags"])
    print(f"parse: лотов {len(cars)}, пропущено {len(skipped)}, в дайджестах {len(index)}; "
          f"с флагами {sum(1 for c in cars if c['flags'])}; топ флагов {flags.most_common(8)}")
    return doc


def _table(counter: collections.Counter[str], header: str) -> list[str]:
    out = [f"| {header} | лотов |", "|---|---:|"]
    for value, n in sorted(counter.items(), key=lambda kv: (-kv[1], kv[0])):
        out.append(f"| {value.replace('|', '/')} | {n} |")
    return out


def render_report(
    doc: dict[str, Any],
    parses: list[tuple[dict[str, Any], LotParse]],
    index: dict[int, DigestEntry],
    digest_problems: list[str],
    digest_orphans: list[int],
) -> str:
    cars = doc["cars"]
    n = len(cars)
    lines = [
        "# Отчёт разбора FoxCars (`parse`)",
        "",
        f"Сгенерировано: {doc['generated_at']}. Посты {doc['source']['from_post']}–"
        f"{doc['source']['to_post']}. Файл не в git (данные клиента).",
        "",
        f"- Лотов: **{n}**; пропущено сообщений: {len(doc['skipped'])} "
        f"({dict(collections.Counter(s['reason'] for s in doc['skipped']))})",
        f"- Лотов без флагов: {sum(1 for c in cars if not c['flags'])}",
        f"- В дайджестах ссылок на лоты: {len(index)}; ссылок на посты вне выгрузки: "
        f"{len(digest_orphans)}{' ' + str(digest_orphans[:20]) if digest_orphans else ''}",
        f"- С фото: {sum(1 for c in cars if c['media']['photos'])}; фото всего: "
        f"{sum(len(c['media']['photos']) for c in cars)}; с видео: "
        f"{sum(1 for c in cars if c['media']['video'])}",
    ]
    if digest_problems:
        lines += ["", "Проблемы дайджестов:", *[f"- {p}" for p in digest_problems]]

    flags = collections.Counter(fl for c in cars for fl in c["flags"])
    lines += ["", "## Флаги", "", *_table(flags, "флаг")]
    for fl in sorted(flags):
        ex = [str(c["source"]["post_id"]) for c in cars if fl in c["flags"]][:EXAMPLES_PER_TYPE]
        lines.append(f"- `{fl}`: посты {', '.join(ex)}")

    def counter_of(key: str) -> collections.Counter[str]:
        return collections.Counter(v for _, p in parses for v in p.observed.get(key, []))

    def field_counter(name: str) -> collections.Counter[str]:
        return collections.Counter("null" if c[name] is None else str(c[name]) for c in cars)

    sections = [
        ("Марки (make)", field_counter("make")),
        ("Кузов: body (по VIN, NHTSA vPIC)", collections.Counter(b for c in cars for b in c["body"] or ["[]"])),
        ("Топливо: как в посте", counter_of("fuel")),
        ("Топливо: fuel", field_counter("fuel")),
        ("КПП: как в посте", counter_of("transmission")),
        ("КПП: transmission", field_counter("transmission")),
        ("Привод: как в посте", counter_of("drive")),
        ("Привод: drive", field_counter("drive")),
        ("Турбо: turbo", field_counter("turbo")),
        ("Неизвестные токены строки двигателя", counter_of("engine_token_unknown")),
        ("Run & Drive: как в посте", counter_of("run_drive")),
        ("Run & Drive: run_drive", field_counter("run_drive")),
        ("Run & Drive: нераспознанные фразы", counter_of("run_drive_unknown")),
        ("Ключи: как в посте", counter_of("keys")),
        ("Подушки: строка", counter_of("airbags")),
        ("Подушки: airbags_deployed", field_counter("airbags_deployed")),
        ("Документ: title_type", counter_of("title_type")),
        ("Документ: title_state", counter_of("title_state")),
        ("Документ: title_note", counter_of("title_note")),
        ("Продавец", counter_of("seller")),
        ("Штат → код", counter_of("state")),
        ("Повреждения: части", counter_of("damage")),
        ("Пометки пробега", counter_of("mileage_note")),
        ("mileage_actual", field_counter("mileage_actual")),
        ("Дата аукциона", field_counter("auction_date")),
        ("Год", field_counter("year")),
    ]
    lines += ["", "## Все встреченные варианты по полям"]
    for title, counter in sections:
        lines += ["", f"### {title}", ""]
        lines += _table(counter, "значение") if counter else ["(нет)"]

    unknown: dict[str, list[tuple[int, str]]] = collections.defaultdict(list)
    for row, p in parses:
        for kind, text in p.unknown:
            unknown[kind].append((row["post_id"], text))
    lines += ["", "## Нераспознанные строки и значения", ""]
    if not unknown:
        lines.append("Нет.")
    for kind in sorted(unknown, key=lambda k: -len(unknown[k])):
        items = unknown[kind]
        lines.append(f"### «{kind}» — {len(items)}")
        lines.append("")
        for pid, text in items[:EXAMPLES_PER_TYPE]:
            lines.append(f"- {pid}: `{text}`")
        lines.append("")
    return "\n".join(lines) + "\n"

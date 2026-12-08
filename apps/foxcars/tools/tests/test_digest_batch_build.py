"""Digest parsing, post classification, batch boundary and car assembly (invented data)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from fcimport.build import build_car, digest_index, media_for
from fcimport.classify import classify, detect_last_batch, entity_text, utf16_len
from fcimport.parse import DigestEntry, parse_digest, parse_lot
from fcimport.paths import ImportLayout

LINK = "https://t.me/FoxCars_katalog/{}"


def make_digest(sections: list[tuple[str, list[tuple[int, str, str]]]], prefix: str = "") -> tuple[str, list[dict[str, Any]]]:
    """Build an invented digest text with Telegram-style UTF-16 entity offsets."""
    text, ents = prefix, []
    for heading, lots in sections:
        ents.append({"type": "bold", "offset": utf16_len(text), "length": utf16_len(heading)})
        text += heading + "\n\n"
        for post_id, title, price in lots:
            ents.append({"type": "text_url", "offset": utf16_len(text), "length": utf16_len(title),
                         "url": LINK.format(post_id)})
            text += title + "\n"
            ents.append({"type": "bold", "offset": utf16_len(text), "length": utf16_len(price)})
            text += price + "\n\n"
    return text, ents


def test_parse_digest_with_emoji_offsets() -> None:
    text, ents = make_digest(
        [
            ("LAND ROVER", [(101, "2019 LAND ROVER RANGE ROVER SPORT HSE", "$21 000")]),
            ("TOYOTA", [(102, "2021 TOYOTA CAMRY SE", "$9 900"), (103, "2020 TOYOTA RAV4 LE", "$7 150")]),
        ],
        prefix="🚗🚙 Подборка\n\n",
    )
    assert entity_text(text, ents[0]["offset"], ents[0]["length"]) == "LAND ROVER"
    entries = parse_digest(500, text, ents)
    assert entries == [
        DigestEntry(101, "LAND ROVER", "2019 LAND ROVER RANGE ROVER SPORT HSE", 21000, 500),
        DigestEntry(102, "TOYOTA", "2021 TOYOTA CAMRY SE", 9900, 500),
        DigestEntry(103, "TOYOTA", "2020 TOYOTA RAV4 LE", 7150, 500),
    ]


def test_classify() -> None:
    lot = "2021 TOYOTA CAMRY SE\nЦена аукциона (Buy Now): $1.\nVIN: X"
    assert classify(lot) == "lot"
    text, ents = make_digest([("KIA", [(7, "2020 KIA SOUL LX", "$1 000")])])
    assert classify(text, ents) == "digest"
    assert classify("Подборка на выходные!") == "other"
    assert classify("") == "other"
    assert classify("2021 год был хорошим") == "other"


def _posts(spec: list[tuple[int, int]]) -> list[tuple[int, datetime]]:
    """(post_id, minutes from t0) -> (post_id, datetime)."""
    t0 = datetime(2026, 1, 1, tzinfo=UTC)
    return [(pid, t0 + timedelta(minutes=m)) for pid, m in spec]


def test_batch_boundary_by_gap() -> None:
    posts = _posts([(1, 0), (2, 1), (3, 2), (10, 3000), (11, 3001), (12, 3020), (13, 3021)])
    batch = detect_last_batch(posts, gap_hours=6)
    assert (batch.from_post, batch.to_post, batch.count) == (10, 13, 4)
    assert batch.boundary_found and batch.prev_post == 3
    assert batch.pauses_inside == [{"after_post": 11, "before_post": 12, "minutes": 19.0}]
    assert batch.gap_before_hours == round(2998 / 60, 2)


def test_batch_skips_newer_run_without_lots() -> None:
    posts = _posts([(1, 0), (2, 1), (3, 2), (9, 5000)])
    batch = detect_last_batch(posts, gap_hours=6, has_lot=lambda pid: pid < 9)
    assert (batch.from_post, batch.to_post) == (1, 3)
    assert batch.skipped_newer_runs == [{"from_post": 9, "to_post": 9, "count": 1}]
    assert not batch.boundary_found  # scan ended inside the batch


def test_digest_index_and_build_flags(tmp_path: Path) -> None:
    text, ents = make_digest([("TOYOTA", [(201, "2021 TOYOTA CAMRY SE", "$9 900")]),
                              ("HONDA", [(202, "2021 TOYOTA RAV4 LE", "$5 000")])])
    rows = [{"post_id": 300, "kind": "digest", "text": text, "entities": ents}]
    index, problems = digest_index(rows)
    assert problems == [] and set(index) == {201, 202}

    layout = ImportLayout(tmp_path)
    lot_text = "2021 TOYOTA CAMRY SE\nЦена аукциона (Buy Now): $9 900.\nПробег: 1 миль (фактический)."
    row = {"post_id": 201, "date": "2026-01-01T00:00:00Z", "edit_date": None, "text": lot_text,
           "media": {"type": "video", "duration": 30.0, "w": 1200, "h": 1256}}
    media, media_flags = media_for(layout, row)
    assert media == {"video": None, "photos": []}
    assert media_flags == ["video_missing", "no_photos"]

    car = build_car(row, parse_lot(lot_text), index[201], media, media_flags)
    assert car["id"] == "fc-201" and car["source"]["url"] == LINK.format(201)
    assert "make_digest_mismatch" not in car["flags"] and "no_photos" in car["flags"]

    rav = "2021 TOYOTA RAV4 LE\nЦена аукциона (Buy Now): $5 100."
    car2 = build_car({**row, "post_id": 202, "text": rav}, parse_lot(rav), index[202], media, [])
    assert {"make_digest_mismatch", "digest_price_mismatch"} <= set(car2["flags"])
    car3 = build_car({**row, "post_id": 203, "text": rav}, parse_lot(rav), None, media, [])
    assert "make_not_in_digest" in car3["flags"]


def test_media_for_reads_frames(tmp_path: Path) -> None:
    layout = ImportLayout(tmp_path)
    layout.video(5).parent.mkdir(parents=True)
    layout.video(5).write_bytes(b"x" * 10)
    d = layout.photo_dir(5)
    d.mkdir(parents=True)
    (d / "frames.json").write_text(
        '{"photos":[{"position":0,"nn":"01","w":1080,"h":810}],"slides":[{"box_detected":true}]}',
        encoding="utf-8",
    )
    row = {"post_id": 5, "media": {"type": "video", "duration": 30.0, "w": 1200, "h": 1256}}
    media, flags = media_for(layout, row)
    assert flags == []
    assert media["video"] == {"file": "videos/5.mp4", "duration_s": 30.0, "w": 1200, "h": 1256,
                              "size_bytes": 10}
    assert media["photos"] == [{"position": 0, "src": "photos/5/01", "w": 1080, "h": 810}]

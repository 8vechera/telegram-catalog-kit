"""trim: which lots stay and which bucket files go (offline, invented data)."""

from __future__ import annotations

from fcimport.trim import choose_keep, files_to_drop


def car(post: int, make: str, price: int | None = 9900) -> dict:
    return {"id": f"fc-{post}", "source_post_id": post, "make": make, "price_usd": price}


def test_choose_keep_prefers_price_photos_newest_and_caps_makes() -> None:
    cars = [car(10, "TOYOTA"), car(9, "TOYOTA"), car(8, "TOYOTA"), car(7, "HONDA"), car(6, "BMW", price=None),
            car(5, "KIA"), car(4, "NOPHOTO")]
    counts = {"fc-10": 9, "fc-9": 9, "fc-8": 9, "fc-7": 2, "fc-6": 9, "fc-5": 5}
    # per_make=2: third TOYOTA waits; HONDA (2 photos) after full-photo lots; BMW (no price) last
    assert choose_keep(cars, counts, keep=5, photos=4, per_make=2) == ["fc-10", "fc-9", "fc-5", "fc-7", "fc-6"]


def test_choose_keep_fills_from_capped_makes_when_short() -> None:
    cars = [car(3, "TOYOTA"), car(2, "TOYOTA"), car(1, "TOYOTA")]
    counts = {c["id"]: 4 for c in cars}
    assert choose_keep(cars, counts, keep=3, photos=4, per_make=1) == ["fc-3", "fc-2", "fc-1"]


def test_choose_keep_skips_lots_without_photos_and_never_exceeds_keep() -> None:
    cars = [car(2, "A"), car(1, "B")]
    assert choose_keep(cars, {"fc-1": 1}, keep=5, photos=4, per_make=3) == ["fc-1"]


def test_files_to_drop_keeps_only_listed_paths_both_sizes() -> None:
    folders = {
        "100": ["01-400.webp", "01-1080.webp", "02-400.webp", "02-1080.webp", "05-400.webp"],
        "200": ["01-400.webp"],              # dropped lot
        "100x": ["note.txt"],                # stray folder / file name
    }
    keep = {"100/01", "100/02"}
    assert files_to_drop(folders, keep) == ["100/05-400.webp", "100x/note.txt", "200/01-400.webp"]

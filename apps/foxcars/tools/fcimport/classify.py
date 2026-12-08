"""Pure helpers: post kind (lot/digest/other), batch boundary by publication gaps, entity text."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal

Kind = Literal["lot", "digest", "other"]

CHANNEL_LINK_RE = re.compile(r"(?:https?://)?t\.me/FoxCars_katalog/(\d+)", re.IGNORECASE)
_LOT_TITLE_RE = re.compile(r"^(?:19|20)\d{2}\s+\S")
_LOT_MARKERS = ("Цена аукциона", "Дата аукциона", "VIN:")


def classify(text: str, entities: Iterable[dict[str, Any]] = ()) -> Kind:
    """Lot = title «<year> <...>» plus a lot field; digest = links to channel posts; else other."""
    first = text.split("\n", 1)[0].strip()
    if _LOT_TITLE_RE.match(first) and any(marker in text for marker in _LOT_MARKERS):
        return "lot"
    for ent in entities:
        if ent.get("type") == "text_url" and CHANNEL_LINK_RE.search(ent.get("url") or ""):
            return "digest"
    return "other"


def entity_text(text: str, offset: int, length: int) -> str:
    """Slice ``text`` by Telegram (UTF-16 code unit) offsets."""
    encoded = text.encode("utf-16-le")
    return encoded[offset * 2 : (offset + length) * 2].decode("utf-16-le")


def utf16_len(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


@dataclass(slots=True)
class Batch:
    """The newest run of posts (with at least one lot) not split by a pause > ``gap_hours``."""

    from_post: int
    to_post: int
    first_date: datetime
    last_date: datetime
    count: int
    gap_hours: float
    boundary_found: bool
    prev_post: int | None = None
    prev_date: datetime | None = None
    pauses_inside: list[dict[str, Any]] = field(default_factory=list)
    skipped_newer_runs: list[dict[str, Any]] = field(default_factory=list)

    @property
    def gap_before_hours(self) -> float | None:
        if self.prev_date is None:
            return None
        return round((self.first_date - self.prev_date).total_seconds() / 3600, 2)


def detect_last_batch(
    posts: Sequence[tuple[int, datetime]],
    *,
    gap_hours: float = 6.0,
    pause_minutes: float = 10.0,
    has_lot: Callable[[int], bool] | None = None,
) -> Batch:
    """Find the newest batch in ``posts`` (any order).

    Posts are split into runs at pauses longer than ``gap_hours``; the newest run that contains a
    lot (``has_lot(post_id)``; any run if ``has_lot`` is None) is the batch. Newer runs without
    lots (e.g. a lone announcement) are reported in ``skipped_newer_runs``. ``boundary_found`` is
    False when the scanned posts end inside the batch (scan further back).
    """
    if not posts:
        raise ValueError("no posts")
    ordered = sorted(posts, key=lambda p: p[0], reverse=True)
    limit = gap_hours * 3600
    skipped: list[dict[str, Any]] = []

    def qualifies(run: list[tuple[int, datetime]]) -> bool:
        return has_lot is None or any(has_lot(pid) for pid, _ in run)

    def make(run: list[tuple[int, datetime]], prev: tuple[int, datetime] | None) -> Batch:
        pauses = []
        for (cur_id, cur_date), (old_id, old_date) in zip(run, run[1:], strict=False):
            gap = (cur_date - old_date).total_seconds()
            if gap > pause_minutes * 60:
                pauses.append(
                    {"after_post": old_id, "before_post": cur_id, "minutes": round(gap / 60, 1)}
                )
        return Batch(
            from_post=run[-1][0],
            to_post=run[0][0],
            first_date=run[-1][1],
            last_date=run[0][1],
            count=len(run),
            gap_hours=gap_hours,
            boundary_found=prev is not None,
            prev_post=prev[0] if prev else None,
            prev_date=prev[1] if prev else None,
            pauses_inside=sorted(pauses, key=lambda p: p["after_post"]),
            skipped_newer_runs=skipped,
        )

    run = [ordered[0]]
    for post in ordered[1:]:
        if (run[-1][1] - post[1]).total_seconds() > limit:
            if qualifies(run):
                return make(run, post)
            skipped.append({"from_post": run[-1][0], "to_post": run[0][0], "count": len(run)})
            run = [post]
        else:
            run.append(post)
    return make(run, None)

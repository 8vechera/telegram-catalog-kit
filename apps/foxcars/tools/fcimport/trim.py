"""``trim`` step: shrink the live demo to N lots × M photos (portfolio mode, 08.12.2026).

The owner declined the offer; the demo, the Mini App and the bot stay online as a portfolio piece, but small:
``--keep`` published lots and only the first ``--photos`` photos of each. Which lots: lots with a price and at
least ``--photos`` photos first, newest posts first, at most ``--per-make`` per make so the catalogue stays varied.

Order (the site never points at a missing file): photo rows past the limit → rows of dropped lots → files.
The bucket itself is the truth for files (listed, not taken from ``supabase_objects.json``), so stray files go too.
Local ``_import/`` is untouched: ``push`` restores the full set at any time (and ``trim`` shrinks it again).
"""

from __future__ import annotations

import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from .paths import ImportLayout
from .push import BUCKET, ROW_BATCH, ObjectState
from .supa import Supa, SupaError

PAGE = 1000  # PostgREST max rows per request on Supabase
FILE_RE = re.compile(r"^(?P<stem>[0-9]{2})-[0-9]+\.webp$")  # 01-400.webp → stem 01


def choose_keep(cars: list[dict[str, Any]], photo_counts: dict[str, int], *, keep: int, photos: int,
                per_make: int) -> list[str]:
    """Ids of the lots to keep. Pure — tested offline.

    Rank: has a price, has ``photos`` photos, newest post. Pass 1 takes at most ``per_make`` per make;
    pass 2 fills the rest in rank order (only if there are not enough makes)."""
    usable = [c for c in cars if photo_counts.get(c["id"], 0) > 0]
    usable.sort(key=lambda c: (c.get("price_usd") is not None, photo_counts[c["id"]] >= photos,
                               c["source_post_id"]), reverse=True)
    chosen: list[str] = []
    made: Counter[str] = Counter()
    for c in usable:
        if len(chosen) == keep:
            break
        make = (c.get("make") or "").upper()
        if made[make] < per_make:
            chosen.append(c["id"])
            made[make] += 1
    if len(chosen) < keep:
        taken = set(chosen)
        chosen += [c["id"] for c in usable if c["id"] not in taken][: keep - len(chosen)]
    return chosen


def files_to_drop(folders: dict[str, list[str]], keep_paths: set[str]) -> list[str]:
    """Bucket names to delete. ``folders``: post folder → file names in it; ``keep_paths``: DB photo paths that
    stay (``29168/01`` → files ``29168/01-400.webp`` and ``-1080.webp``). Anything else goes. Pure — tested."""
    out: list[str] = []
    for folder, names in sorted(folders.items()):
        for name in sorted(names):
            m = FILE_RE.match(name)
            if m is None or f"{folder}/{m['stem']}" not in keep_paths:
                out.append(f"{folder}/{name}")
    return out


# --- Supabase I/O ------------------------------------------------------------------------------------------
def _get_all(supa: Supa, path: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    while True:
        page = supa.rest_json("GET", f"{path}&limit={PAGE}&offset={len(rows)}") or []
        rows += page
        if len(page) < PAGE:
            return rows


def _list(supa: Supa, prefix: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    while True:
        page = supa.rest_json("POST", f"/storage/v1/object/list/{BUCKET}",
                              {"prefix": prefix, "limit": PAGE, "offset": len(out),
                               "sortBy": {"column": "name", "order": "asc"}}) or []
        out += page
        if len(page) < PAGE:
            return out


def bucket_folders(supa: Supa, workers: int = 8) -> dict[str, list[str]]:
    """Every top-level folder of the bucket → its file names."""
    roots = [o["name"] for o in _list(supa, "") if o.get("id") is None]  # folders have no id
    with ThreadPoolExecutor(max_workers=workers) as pool:
        listed = pool.map(lambda f: [o["name"] for o in _list(supa, f"{f}/") if o.get("id")], roots)
        return dict(zip(roots, listed, strict=True))


def run_trim(layout: ImportLayout, *, keep: int, photos: int, per_make: int, dry_run: bool) -> None:
    if keep < 1 or photos < 1:
        raise SupaError("--keep и --photos должны быть ≥ 1")
    supa = Supa.from_secrets()
    cars = _get_all(supa, "/rest/v1/cars?select=id,source_post_id,make,model,year,price_usd"
                          "&status=eq.published&order=source_post_id.desc")
    photo_rows = _get_all(supa, "/rest/v1/car_photos?select=car_id,position,path&order=car_id,position")
    counts = Counter(r["car_id"] for r in photo_rows)
    keep_ids = choose_keep(cars, counts, keep=keep, photos=photos, per_make=per_make)
    keep_set = set(keep_ids)
    by_id = {c["id"]: c for c in cars}
    drop_lots = [c["id"] for c in cars if c["id"] not in keep_set]
    extra_rows = sum(1 for r in photo_rows if r["car_id"] in keep_set and r["position"] >= photos)

    print(f"trim: в базе опубликовано {len(cars)} лотов, строк фото {len(photo_rows)}")
    print(f"trim: оставляю {len(keep_ids)} лотов × до {photos} фото; удаляю лотов {len(drop_lots)}, "
          f"лишних строк фото у оставшихся {extra_rows}")
    makes = Counter((by_id[i].get("make") or "?").upper() for i in keep_ids)
    print(f"trim: марок {len(makes)}: " + ", ".join(f"{m} {n}" for m, n in makes.most_common()))
    prices = sorted(by_id[i]["price_usd"] for i in keep_ids if by_id[i].get("price_usd") is not None)
    if prices:
        print(f"trim: цены ${prices[0]:,} … ${prices[-1]:,} (с ценой {len(prices)} из {len(keep_ids)})")

    kept_rows: dict[str, list[dict[str, Any]]] = {i: [] for i in keep_ids}
    for r in photo_rows:  # ordered by car_id, position
        if r["car_id"] in kept_rows and len(kept_rows[r["car_id"]]) < photos:
            kept_rows[r["car_id"]].append(r)
    keep_paths = {r["path"] for rows in kept_rows.values() for r in rows}
    folders = bucket_folders(supa)
    drop_files = files_to_drop(folders, keep_paths)
    total_files = sum(len(v) for v in folders.values())
    print(f"trim: в бакете {len(folders)} папок, {total_files} файлов → удалить {len(drop_files)}, "
          f"останется {total_files - len(drop_files)}")
    if dry_run:
        print("trim: --dry-run, ничего не меняю")
        return

    # 1) rows: photos past the limit, then the dropped lots (car_photos go with them: on delete cascade)
    for car_id, rows in kept_rows.items():
        if counts[car_id] > len(rows):
            kept = ",".join(str(r["position"]) for r in rows)
            supa.rest_json("DELETE", f"/rest/v1/car_photos?car_id=eq.{car_id}&position=not.in.({kept})",
                           prefer="return=minimal")
    for i in range(0, len(drop_lots), ROW_BATCH):
        ids = ",".join(drop_lots[i : i + ROW_BATCH])
        supa.rest_json("DELETE", f"/rest/v1/cars?id=in.({ids})", prefer="return=minimal")
    # 2) files
    for i in range(0, len(drop_files), 900):
        supa.rest_json("DELETE", f"/storage/v1/object/{BUCKET}", {"prefixes": drop_files[i : i + 900]})
    ObjectState(layout.root / "supabase_objects.json").drop(drop_files)

    # 3) check as the site sees it (publishable key) + what is left in the bucket
    seen = supa.rest_json("GET", f"/rest/v1/cars?select=id&status=eq.published&limit={PAGE}", key="publishable")
    left = bucket_folders(supa)
    left_files = sum(len(v) for v in left.values())
    rows_left = _get_all(supa, "/rest/v1/car_photos?select=car_id&order=car_id")
    cover = kept_rows[keep_ids[0]][0]["path"] if keep_ids and kept_rows[keep_ids[0]] else None
    cover_status = None
    if cover:
        cover_status, _ = supa.request("GET", f"/storage/v1/object/public/{BUCKET}/{cover}-400.webp",
                                       key="publishable")
    print(f"trim: готово — сайт (ключ publishable) видит лотов {len(seen or [])}; строк фото {len(rows_left)}, "
          f"папок {len(left)}, файлов {left_files}; обложка {cover}-400.webp → {cover_status}")

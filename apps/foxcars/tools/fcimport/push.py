"""``push`` step: cars.json + photos → Supabase (Storage bucket ``car-photos`` + tables ``cars``/``car_photos``).

Order: photos first, rows second — a published lot never points at missing files. Idempotent:
uploaded objects are remembered in ``_import/supabase_objects.json`` (name → size) and skipped next time;
rows are upserted by id. ``--prune`` deletes lots whose auction is before ``--from-date`` (rows + files)
to stay under the free 1 GB of Storage. Videos are not uploaded (2+ GB): the car page links to the post.
"""

from __future__ import annotations

import json
import threading
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date
from pathlib import Path
from typing import Any

from .paths import ImportLayout, write_json_atomic
from .supa import Supa, SupaError

BUCKET = "car-photos"
SIZES = (400, 1080)
ROW_BATCH = 100
CACHE_CONTROL = "max-age=31536000"  # имена файлов не меняются: <post_id>/<NN>-<size>.webp

CAR_COLUMNS = (
    "title", "year", "make", "model", "trim", "body", "price_usd", "mileage_mi", "mileage_actual", "engine_l",
    "turbo", "power_hp", "fuel", "transmission", "drive", "run_drive", "run_drive_text", "keys",
    "airbags_deployed", "damage", "title_type", "title_state", "title_note", "seller", "state", "state_code",
    "auction_date", "vin_masked", "flags", "raw_text",
)


def photo_path(src: str) -> str:
    """cars.json ``photos/29167/01`` → DB/bucket ``29167/01``."""
    return src.removeprefix("photos/")


def car_row(car: dict[str, Any]) -> dict[str, Any]:
    src = car["source"]
    return {
        "id": car["id"],
        "status": "published",
        "source_post_id": src["post_id"],
        "source_date": src["date"],
        "source_edit_date": src.get("edit_date"),
        "source_url": src["url"],
        **{k: car[k] for k in CAR_COLUMNS},
    }


def photo_rows(car: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {"car_id": car["id"], "position": p["position"], "path": photo_path(p["src"]), "w": p["w"], "h": p["h"]}
        for p in car["media"]["photos"]
    ]


def select_cars(cars: list[dict[str, Any]], from_date: str, limit: int | None = None) -> list[dict[str, Any]]:
    """Lots with an auction on/after ``from_date`` and at least one photo; newest posts first."""
    out = [c for c in cars if c["auction_date"] and c["auction_date"] >= from_date and c["media"]["photos"]]
    out.sort(key=lambda c: c["source"]["post_id"], reverse=True)
    return out[:limit] if limit else out


def local_objects(layout: ImportLayout, cars: list[dict[str, Any]]) -> dict[str, Path]:
    """Bucket object name → local file, for every photo size of the given lots."""
    out: dict[str, Path] = {}
    for car in cars:
        for p in car["media"]["photos"]:
            for size in SIZES:
                local = layout.root / f"{p['src']}-{size}.webp"
                if not local.is_file():
                    raise SupaError(f"нет файла {local} (запустите frames)")
                out[f"{photo_path(p['src'])}-{size}.webp"] = local
    return out


class ObjectState:
    """``_import/supabase_objects.json``: what is already in the bucket (name → size)."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.lock = threading.Lock()
        self.data: dict[str, int] = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
        self.dirty = 0

    def has(self, name: str, size: int) -> bool:
        return self.data.get(name) == size

    def put(self, name: str, size: int) -> None:
        with self.lock:
            self.data[name] = size
            self.dirty += 1
            if self.dirty >= 200:
                self.save_locked()

    def drop(self, names: list[str]) -> None:
        with self.lock:
            for n in names:
                self.data.pop(n, None)
            self.save_locked()

    def save(self) -> None:
        with self.lock:
            self.save_locked()

    def save_locked(self) -> None:
        write_json_atomic(self.path, dict(sorted(self.data.items())))
        self.dirty = 0


def put_object(supa: Supa, name: str, local: Path) -> None:
    body = local.read_bytes()
    quoted = "/".join(urllib.parse.quote(part) for part in name.split("/"))
    for attempt in range(3):
        status, data = supa.request(
            "POST", f"/storage/v1/object/{BUCKET}/{quoted}", body=body,
            headers={"Content-Type": "image/webp", "x-upsert": "true", "cache-control": CACHE_CONTROL},
            timeout=120,
        )
        if status < 300:
            return
        if status < 500 and status != 429:
            break
    raise SupaError(supa.redact(f"загрузка {name} → {status}: {data[:300].decode('utf-8', 'replace')}"))


def push_photos(supa: Supa, state: ObjectState, objects: dict[str, Path], workers: int) -> int:
    todo = [(n, p) for n, p in objects.items() if not state.has(n, p.stat().st_size)]
    total_mb = sum(p.stat().st_size for _, p in todo) / 1e6
    print(f"push: файлов {len(objects)}, уже в бакете {len(objects) - len(todo)}, загрузить {len(todo)} ({total_mb:.0f} МБ)")
    done = 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(put_object, supa, n, p): (n, p) for n, p in todo}
        for fut in as_completed(futures):
            n, p = futures[fut]
            fut.result()
            state.put(n, p.stat().st_size)
            done += 1
            if done % 500 == 0 or done == len(todo):
                print(f"  фото: {done}/{len(todo)}")
    state.save()
    return done


def upsert_rows(supa: Supa, cars: list[dict[str, Any]]) -> None:
    for i in range(0, len(cars), ROW_BATCH):
        chunk = cars[i : i + ROW_BATCH]
        supa.rest_json("POST", "/rest/v1/cars?on_conflict=id", [car_row(c) for c in chunk],
                       prefer="resolution=merge-duplicates,return=minimal")
        ids = ",".join(c["id"] for c in chunk)
        supa.rest_json("DELETE", f"/rest/v1/car_photos?car_id=in.({ids})", prefer="return=minimal")
        rows = [r for c in chunk for r in photo_rows(c)]
        supa.rest_json("POST", "/rest/v1/car_photos", rows, prefer="return=minimal")
        print(f"  лоты: {min(i + ROW_BATCH, len(cars))}/{len(cars)}")


def stale_lots(supa: Supa, from_date: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = supa.rest_json(
        "GET", f"/rest/v1/cars?select=id,source_post_id,auction_date&auction_date=lt.{from_date}&limit=10000"
    ) or []
    return rows


def prune(supa: Supa, state: ObjectState, stale: list[dict[str, Any]]) -> None:
    names: list[str] = []
    for lot in stale:
        listed = supa.rest_json("POST", f"/storage/v1/object/list/{BUCKET}",
                                {"prefix": f"{lot['source_post_id']}/", "limit": 1000}) or []
        names += [f"{lot['source_post_id']}/{o['name']}" for o in listed]
    for i in range(0, len(names), 900):
        supa.rest_json("DELETE", f"/storage/v1/object/{BUCKET}", {"prefixes": names[i : i + 900]})
    state.drop(names)
    for i in range(0, len(stale), ROW_BATCH):
        ids = ",".join(r["id"] for r in stale[i : i + ROW_BATCH])
        supa.rest_json("DELETE", f"/rest/v1/cars?id=in.({ids})", prefer="return=minimal")
    print(f"push --prune: удалено лотов {len(stale)}, файлов {len(names)}")


def verify(supa: Supa, cars: list[dict[str, Any]]) -> None:
    """As the site sees it: anon (publishable key) count + one public photo URL."""
    status, data = supa.request("GET", "/rest/v1/cars?select=id&status=eq.published&limit=1",
                                key="publishable", headers={"Prefer": "count=exact"})
    if status >= 300:
        raise SupaError(supa.redact(f"проверка как аноним → {status}: {data[:200].decode('utf-8', 'replace')}"))
    st, _ = supa.request("HEAD", "/rest/v1/cars?select=id&status=eq.published", key="publishable",
                         headers={"Prefer": "count=exact"})
    cover = photo_path(cars[0]["media"]["photos"][0]["src"]) if cars else None
    photo_status = None
    if cover:
        photo_status, _ = supa.request("GET", f"/storage/v1/object/public/{BUCKET}/{cover}-400.webp", key="publishable")
    print(f"проверка (как сайт): REST {status}, обложка {cover}-400.webp → {photo_status}")


def run_push(layout: ImportLayout, *, from_date: str | None, do_prune: bool, workers: int, dry_run: bool,
             limit: int | None) -> None:
    supa = Supa.from_secrets()
    doc = json.loads(layout.cars.read_text(encoding="utf-8"))
    since = from_date or date.today().isoformat()
    cars = select_cars(doc["cars"], since, limit)
    objects = local_objects(layout, cars)
    size_mb = sum(p.stat().st_size for p in objects.values()) / 1e6
    print(f"push: лотов с аукционом от {since}: {len(cars)} из {len(doc['cars'])}, фото {len(objects)} файлов, "
          f"{size_mb:.0f} МБ")
    stale = stale_lots(supa, since)
    print(f"push: в базе лотов с прошедшим аукционом (< {since}): {len(stale)}"
          + ("" if do_prune else " — не трогаю (флаг --prune)"))
    if dry_run:
        print("push: --dry-run, ничего не меняю")
        return
    state = ObjectState(layout.root / "supabase_objects.json")
    if do_prune and stale:
        prune(supa, state, stale)
    push_photos(supa, state, objects, workers)
    upsert_rows(supa, cars)
    verify(supa, cars)

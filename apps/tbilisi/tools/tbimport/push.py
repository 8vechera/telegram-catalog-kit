"""``push``: ``listings.json`` + ``sources.json`` + photos → Supabase (bucket ``listing-photos`` + tables).

Order: photos first, rows second — a published listing never points at a missing file. Rows go in ONE psql
transaction (listings upsert, stale photo rows deleted, photo rows upsert): all or nothing, and unchanged rows are
not rewritten (``... do update ... where ... is distinct from ...``), so a repeated push changes nothing.
``status`` is set only on insert ('published'): a listing marked rented/archived later is never resurrected.
Uploaded files are remembered in ``_import/supabase_objects.json`` (name → sha256) and skipped next time; files of
pushed listings that are no longer local are deleted from the bucket. ``--dry-run`` needs no secrets: it validates,
counts and writes the exact SQL to ``_import/push.sql``.
"""

from __future__ import annotations

import hashlib
import json
import secrets as _secrets
import threading
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from .districts import BY_SLUG
from .paths import ImportLayout, read_json, write_json_atomic, write_text_atomic
from .schema import (
    LISTING_COLUMNS, LISTING_SELECT, PHOTO_COLUMNS, PHOTO_SIZES, PHOTOS_EMBED, SOURCE_COLUMNS, validate_listing,
    validate_source,
)
from .supa import Supa, SupaError

BUCKET = "listing-photos"
CACHE_CONTROL = "max-age=86400"  # names are stable (<id>/<NN>): a re-shot photo must not stay cached for long
MAX_BYTES = 1_048_576

#: written on insert and on update (everything except the key and status)
UPSERT_COLUMNS = tuple(c for c in LISTING_COLUMNS if c != "id") + SOURCE_COLUMNS


class PushError(RuntimeError):
    pass


# ── input ─────────────────────────────────────────────────────────────────────────────────────────────
def load_batch(layout: ImportLayout) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    for p in (layout.listings, layout.sources):
        if not p.is_file():
            raise PushError(f"нет {p.name} — сначала prepare")
    doc = read_json(layout.listings)
    if doc.get("select") != LISTING_SELECT:
        raise PushError("listings.json от другой версии контракта — запустите prepare заново")
    listings: list[dict[str, Any]] = doc["listings"]
    sources: dict[str, dict[str, Any]] = read_json(layout.sources)
    problems = []
    for row in listings:
        src = sources.get(str(row.get("id")))
        if src is None:
            problems.append(f"#{row.get('id')}: нет записи в sources.json")
            continue
        problems += [f"#{row['id']}: {p}" for p in validate_listing(row, frozenset(BY_SLUG)) + validate_source(src)]
    if problems:
        raise PushError("строки не прошли проверку:\n  " + "\n  ".join(problems))
    return listings, sources


def local_objects(layout: ImportLayout, listings: list[dict[str, Any]]) -> dict[str, Path]:
    """Bucket object name → local file, for every photo size of the given listings."""
    out: dict[str, Path] = {}
    for row in listings:
        for ph in row[PHOTOS_EMBED]:
            for size in PHOTO_SIZES:
                local = layout.photo_file(ph["path"], size)
                if not local.is_file():
                    raise PushError(f"нет файла {local} (запустите prepare)")
                if local.stat().st_size > MAX_BYTES:
                    raise PushError(f"{local.name} больше лимита бакета 1 МБ")
                out[f"{ph['path']}-{size}.webp"] = local
    return out


# ── SQL ───────────────────────────────────────────────────────────────────────────────────────────────
def _dollar(payload: str) -> str:
    """A dollar-quote tag that does not occur in the payload."""
    while True:
        tag = f"$tb{_secrets.token_hex(4)}$"
        if tag not in payload:
            return tag


def _literal(data: Any) -> str:
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    tag = _dollar(payload)
    return f"{tag}{payload}{tag}::jsonb"


def build_push_sql(listings: list[dict[str, Any]], sources: dict[str, dict[str, Any]], *, schema: str = "public",
                   archive_missing: bool = False) -> str:
    """The whole row update as one psql script (stdin). ``schema`` is for the offline check in a scratch schema."""
    rows = [{**{k: r[k] for k in LISTING_COLUMNS}, **sources[str(r["id"])]} for r in listings]
    photos = [{"listing_id": r["id"], **{k: ph[k] for k in PHOTO_COLUMNS}} for r in listings for ph in r[PHOTOS_EMBED]]
    s = schema
    cols = ", ".join(UPSERT_COLUMNS)
    excluded = ", ".join(f"excluded.{c}" for c in UPSERT_COLUMNS)
    current = ", ".join(f"t.{c}" for c in UPSERT_COLUMNS)
    archive = (
        f"update {s}.listings set status = 'archived'\n"
        f"where status = 'published' and source_post_id is not null and id not in (select id from _tb_listings);\n"
        if archive_missing else ""
    )
    return f"""\\set ON_ERROR_STOP on
begin;
set local statement_timeout = '120s';

create temp table _tb_listings on commit drop as
  select * from jsonb_populate_recordset(null::{s}.listings, {_literal(rows)});
create temp table _tb_photos on commit drop as
  select * from jsonb_populate_recordset(null::{s}.listing_photos, {_literal(photos)});

select count(*) as tb_new from _tb_listings n where not exists (select 1 from {s}.listings l where l.id = n.id) \\gset

with up as (
  insert into {s}.listings as t (id, status, {cols})
  select id, 'published', {cols} from _tb_listings
  on conflict (id) do update
    set ({cols}) = ({excluded})
    where ({current}) is distinct from ({excluded})
  returning 1
)
select count(*) as tb_written from up \\gset

with gone as (
  delete from {s}.listing_photos p
  where p.listing_id in (select id from _tb_listings)
    and not exists (select 1 from _tb_photos n where n.listing_id = p.listing_id and n.position = p.position)
  returning 1
)
select count(*) as tb_photos_deleted from gone \\gset

with up as (
  insert into {s}.listing_photos as t (listing_id, position, path, w, h)
  select listing_id, position, path, w, h from _tb_photos
  on conflict (listing_id, position) do update
    set (path, w, h) = (excluded.path, excluded.w, excluded.h)
    where (t.path, t.w, t.h) is distinct from (excluded.path, excluded.w, excluded.h)
  returning 1
)
select count(*) as tb_photos_written from up \\gset

{archive}select json_build_object(
  'batch', (select count(*) from _tb_listings),
  'inserted', :tb_new,
  'updated', :tb_written - :tb_new,
  'photos_written', :tb_photos_written,
  'photos_deleted', :tb_photos_deleted,
  'published_total', (select count(*) from {s}.listings where status = 'published'))::text as summary;
commit;
"""


# ── Storage ───────────────────────────────────────────────────────────────────────────────────────────
class ObjectState:
    """``_import/supabase_objects.json``: what is already in the bucket (name → sha256)."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.lock = threading.Lock()
        self.data: dict[str, str] = read_json(path) if path.is_file() else {}

    def has(self, name: str, digest: str) -> bool:
        return self.data.get(name) == digest

    def put(self, name: str, digest: str) -> None:
        with self.lock:
            self.data[name] = digest

    def drop(self, names: list[str]) -> None:
        with self.lock:
            for n in names:
                self.data.pop(n, None)

    def save(self) -> None:
        with self.lock:
            write_json_atomic(self.path, dict(sorted(self.data.items())))


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def put_object(supa: Supa, name: str, local: Path) -> None:
    body = local.read_bytes()
    quoted = "/".join(urllib.parse.quote(part) for part in name.split("/"))
    status, data = 0, b""
    for _ in range(3):
        status, data = supa.request(
            "POST", f"/storage/v1/object/{BUCKET}/{quoted}", body=body,
            headers={"Content-Type": "image/webp", "x-upsert": "true", "cache-control": CACHE_CONTROL}, timeout=120,
        )
        if status < 300:
            return
        if status < 500 and status != 429:
            break
    raise SupaError(supa.redact(f"загрузка {name} → {status}: {data[:300].decode('utf-8', 'replace')}"))


def push_photos(supa: Supa, state: ObjectState, objects: dict[str, Path], workers: int) -> int:
    digests = {n: sha256(p) for n, p in objects.items()}
    todo = [(n, p) for n, p in objects.items() if not state.has(n, digests[n])]
    mb = sum(p.stat().st_size for _, p in todo) / 1e6
    print(f"push: файлов {len(objects)}, уже в бакете {len(objects) - len(todo)}, загрузить {len(todo)} ({mb:.1f} МБ)")
    try:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {pool.submit(put_object, supa, n, p): n for n, p in todo}
            for fut in as_completed(futures):
                fut.result()
                state.put(futures[fut], digests[futures[fut]])
    finally:
        state.save()
    return len(todo)


def remove_stale_objects(supa: Supa, state: ObjectState, listings: list[dict[str, Any]], objects: dict[str, Path]) -> int:
    """Files under ``<id>/`` of the pushed listings that are no longer local (photo removed) → deleted."""
    stale: list[str] = []
    for row in listings:
        listed = supa.rest_json("POST", f"/storage/v1/object/list/{BUCKET}",
                                {"prefix": f"{row['id']}/", "limit": 1000}) or []
        stale += [f"{row['id']}/{o['name']}" for o in listed if f"{row['id']}/{o['name']}" not in objects]
    if stale:
        supa.rest_json("DELETE", f"/storage/v1/object/{BUCKET}", {"prefixes": stale})
        state.drop(stale)
        state.save()
    return len(stale)


def verify_as_site(supa: Supa, listings: list[dict[str, Any]]) -> None:
    """What the frontend sees with the publishable key: one catalogue row + one public photo URL."""
    q = urllib.parse.urlencode({"select": LISTING_SELECT, "status": "eq.published", "order": "listed_at.desc,id.desc",
                                "limit": "1"})
    status, data = supa.request("GET", f"/rest/v1/listings?{q}", key="publishable")
    if status >= 300:
        raise SupaError(supa.redact(f"проверка как сайт → {status}: {data[:300].decode('utf-8', 'replace')}"))
    cover = listings[0][PHOTOS_EMBED][0]["path"] if listings else None
    photo_status = None
    if cover:
        photo_status, _ = supa.request("GET", f"/storage/v1/object/public/{BUCKET}/{cover}-400.webp", key="publishable")
    print(f"проверка (как сайт, ключ publishable): REST {status}, строк {len(json.loads(data))}; "
          f"обложка {cover}-400.webp → {photo_status}")
    if photo_status is not None and photo_status >= 300:
        raise SupaError(f"обложка не открывается по публичной ссылке ({photo_status})")


# ── main step ─────────────────────────────────────────────────────────────────────────────────────────
def run_push(layout: ImportLayout, *, dry_run: bool, archive_missing: bool = False, workers: int = 4) -> dict[str, Any]:
    supa = None if dry_run else Supa.from_secrets()  # fail fast, before any work
    listings, sources = load_batch(layout)
    objects = local_objects(layout, listings)
    size_mb = sum(p.stat().st_size for p in objects.values()) / 1e6
    sql = build_push_sql(listings, sources, archive_missing=archive_missing)
    write_text_atomic(layout.push_sql, sql)
    state = ObjectState(layout.objects_state)
    unknown = sum(not state.has(n, sha256(p)) for n, p in objects.items())
    print(f"push: объявлений {len(listings)}, фото {sum(len(r[PHOTOS_EMBED]) for r in listings)} "
          f"({len(objects)} файлов, {size_mb:.1f} МБ; по журналу не загружено {unknown}); "
          f"SQL → {layout.push_sql.name}")
    if dry_run:
        print("push: --dry-run — секреты не нужны, в Supabase ничего не отправляю")
        return {"dry_run": True, "listings": len(listings), "files": len(objects), "files_to_upload": unknown}
    assert supa is not None
    uploaded = push_photos(supa, state, objects, workers)
    out = supa.psql("-t", "-A", sql=sql)
    summary = json.loads(next(line for line in reversed(out.splitlines()) if line.startswith("{")))
    print(f"push: строки — {summary}")
    removed = remove_stale_objects(supa, state, listings, objects)
    print(f"push: загружено файлов {uploaded}, удалено лишних {removed}")
    verify_as_site(supa, listings)
    return {"dry_run": False, "uploaded": uploaded, "removed": removed, **summary}

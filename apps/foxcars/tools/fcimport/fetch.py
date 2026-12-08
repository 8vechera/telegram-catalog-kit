"""Telegram side (read-only): ``whoami``, ``inspect`` and ``fetch`` of the last batch."""

from __future__ import annotations

import collections
import os
import re
import time
from datetime import UTC, datetime
from typing import Any

from telethon import TelegramClient, errors
from telethon.tl import functions, types
from telethon.tl.custom.message import Message

from . import readonly_guard
from .classify import Batch, classify, detect_last_batch
from .paths import ImportLayout, write_json_atomic, write_jsonl_atomic
from .tg import CHANNEL, connected_client, with_flood_retry

SCHEMA_VERSION = 1
DOWNLOAD_PART_KB = 1024
_CAMEL_RE = re.compile(r"(?<!^)(?=[A-Z])")


def iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def entity_type_name(entity: types.TypeMessageEntity) -> str:
    """``MessageEntityTextUrl`` -> ``text_url``."""
    return _CAMEL_RE.sub("_", type(entity).__name__.removeprefix("MessageEntity")).lower()


def media_info(message: Message) -> dict[str, Any] | None:
    media = message.media
    if media is None:
        return None
    if message.video and message.document:
        doc = message.document
        video_attr = next(
            (a for a in doc.attributes if isinstance(a, types.DocumentAttributeVideo)), None
        )
        return {
            "type": "video",
            "mime": doc.mime_type,
            "size": doc.size,
            "duration": float(video_attr.duration) if video_attr else None,
            "w": video_attr.w if video_attr else None,
            "h": video_attr.h if video_attr else None,
            "thumbs": [getattr(t, "type", None) for t in (doc.thumbs or [])],
            "doc_id": doc.id,
        }
    if message.photo:
        sizes = [s for s in message.photo.sizes if getattr(s, "w", None)]
        biggest = max(sizes, key=lambda s: s.w * s.h) if sizes else None
        return {
            "type": "photo",
            "w": biggest.w if biggest else None,
            "h": biggest.h if biggest else None,
        }
    if message.document:
        return {"type": "document", "mime": message.document.mime_type, "size": message.document.size}
    return {"type": type(media).__name__.removeprefix("MessageMedia").lower()}


def message_to_row(message: Message) -> dict[str, Any]:
    text = message.message or ""
    entities = [
        {
            "type": entity_type_name(e),
            "offset": e.offset,
            "length": e.length,
            **({"url": e.url} if getattr(e, "url", None) else {}),
        }
        for e in (message.entities or [])
    ]
    return {
        "post_id": message.id,
        "date": iso(message.date),
        "edit_date": iso(message.edit_date),
        "text": text,
        "kind": classify(text, entities),
        "grouped_id": message.grouped_id,
        "entities": entities,
        "media": media_info(message),
    }


async def whoami() -> None:
    async with connected_client() as client:
        me = await client.get_me()
        name = " ".join(x for x in (me.first_name, me.last_name) if x)
        print(f"Сессия авторизована: {name} (@{me.username or '—'}), bot={bool(me.bot)}")


async def _channel(client: TelegramClient) -> types.Channel:
    return await with_flood_retry(lambda: client.get_entity(CHANNEL), what="resolve channel")


async def _scan(
    client: TelegramClient, channel: types.Channel, *, limit: int, max_scan: int, gap_hours: float
) -> tuple[list[Message], Batch]:
    """Read ``limit`` newest posts, continuing (up to ``max_scan``) until the batch boundary."""
    messages: list[Message] = []

    async def read_chunk(offset_id: int, count: int) -> list[Message]:
        return [m async for m in client.iter_messages(channel, limit=count, offset_id=offset_id)]

    offset_id = 0
    while True:
        want = limit if not messages else min(300, max_scan - len(messages))
        if want <= 0:
            break
        chunk = await with_flood_retry(
            lambda o=offset_id, w=want: read_chunk(o, w), what="read history"
        )
        if not chunk:
            break
        messages.extend(chunk)
        offset_id = chunk[-1].id
        batch = _batch_of(messages, gap_hours)
        if batch.boundary_found and len(messages) >= limit:
            return messages, batch
    return messages, _batch_of(messages, gap_hours)


def _batch_of(messages: list[Message], gap_hours: float) -> Batch:
    lot_ids = {m.id for m in messages if classify(m.message or "", []) == "lot"}
    return detect_last_batch(
        [(m.id, m.date) for m in messages], gap_hours=gap_hours, has_lot=lot_ids.__contains__
    )


def _print_batch(batch: Batch) -> None:
    print(
        f"Последний пакет: посты {batch.from_post}–{batch.to_post} ({batch.count} сообщ.), "
        f"{iso(batch.first_date)} … {iso(batch.last_date)}"
    )
    if batch.boundary_found:
        print(
            f"  граница: перед ним пост {batch.prev_post} от {iso(batch.prev_date)} — "
            f"пауза {batch.gap_before_hours} ч (порог {batch.gap_hours} ч)"
        )
    else:
        print("  ВНИМАНИЕ: граница не найдена в просмотренных постах (увеличьте --max-scan)")
    for run in batch.skipped_newer_runs:
        print(f"  пропущен более новый отрезок без лотов: {run['from_post']}–{run['to_post']}")
    for pause in batch.pauses_inside:
        print(
            f"  пауза внутри пакета: {pause['minutes']} мин между {pause['after_post']} и "
            f"{pause['before_post']}"
        )


async def inspect(*, limit: int, max_scan: int, gap_hours: float) -> None:
    async with connected_client() as client:
        channel = await _channel(client)
        messages, batch = await _scan(
            client, channel, limit=limit, max_scan=max_scan, gap_hours=gap_hours
        )
    recent = messages[:limit]
    rows = [message_to_row(m) for m in recent]
    print(f"Канал @{CHANNEL}: просмотрено {len(recent)} последних сообщений "
          f"({rows[-1]['post_id']}–{rows[0]['post_id']})")
    by_date: dict[str, collections.Counter[str]] = collections.defaultdict(collections.Counter)
    for row in rows:
        by_date[row["date"][:10]][row["kind"]] += 1
    print("Дата (UTC)   lot  digest  other")
    for day in sorted(by_date):
        c = by_date[day]
        print(f"{day}  {c['lot']:4} {c['digest']:7} {c['other']:6}")
    kinds = collections.Counter(r["kind"] for r in rows)
    media = collections.Counter((r["media"] or {}).get("type", "none") for r in rows)
    print(f"Итого: {dict(kinds)}; медиа: {dict(media)}")
    _print_batch(batch)
    in_batch = [m for m in messages if batch.from_post <= m.id <= batch.to_post]
    bk = collections.Counter(classify(m.message or "", []) for m in in_batch)
    print(f"  в пакете (по тексту): lot={bk['lot']}, прочее={len(in_batch) - bk['lot']}")
    _print_guard()


def _print_guard() -> None:
    allowed = dict(sorted(readonly_guard.stats["allowed"].items()))
    blocked = dict(readonly_guard.stats["blocked"])
    print(f"guard: разрешено {allowed}; заблокировано {blocked or 'ничего'}")


async def _download_video(
    client: TelegramClient, message: Message, layout: ImportLayout
) -> tuple[str, int]:
    """Download one video. Returns (status, bytes): status in {new, skipped}."""
    target = layout.video(message.id)
    size = message.document.size
    if target.is_file() and target.stat().st_size == size:
        return "skipped", size
    part = target.with_name(target.name + ".part")
    document = message.document

    async def attempt() -> None:
        # download_file with 1 MB parts: ~8x fewer GetFile round trips than download_media's
        # default 128 KB parts for 2 MB files (sequential, same read-only requests).
        with part.open("wb") as fh:
            await client.download_file(
                document, fh, part_size_kb=DOWNLOAD_PART_KB, file_size=size
            )

    async def attempt_with_fresh_reference() -> None:
        nonlocal document
        try:
            await attempt()
        except (errors.FileReferenceExpiredError, errors.FilerefUpgradeNeededError):
            fresh = await client.get_messages(message.peer_id, ids=message.id)
            if fresh is None or fresh.document is None:
                raise
            document = fresh.document
            await attempt()

    await with_flood_retry(attempt_with_fresh_reference, what=f"video {message.id}")
    got = part.stat().st_size
    if got != size:
        part.unlink(missing_ok=True)
        raise OSError(f"size mismatch: got {got}, expected {size}")
    os.replace(part, target)
    return "new", size


async def _download_avatar(client: TelegramClient, channel: types.Channel, layout: ImportLayout) -> str | None:
    if layout.avatar.is_file() and layout.avatar.stat().st_size > 0:
        return layout.rel(layout.avatar)
    layout.channel_dir.mkdir(parents=True, exist_ok=True)
    part = layout.avatar.with_name("avatar.jpg.part")

    async def attempt() -> Any:
        with part.open("wb") as fh:
            return await client.download_profile_photo(channel, file=fh, download_big=True)

    result = await with_flood_retry(attempt, what="avatar")
    if result is None or part.stat().st_size == 0:
        part.unlink(missing_ok=True)
        return None
    os.replace(part, layout.avatar)
    return layout.rel(layout.avatar)


async def fetch(
    layout: ImportLayout,
    *,
    limit: int,
    max_scan: int,
    gap_hours: float,
    from_post: int | None = None,
    to_post: int | None = None,
) -> dict[str, Any]:
    errors: list[dict[str, Any]] = []
    layout.videos_dir.mkdir(parents=True, exist_ok=True)
    async with connected_client() as client:
        channel = await _channel(client)
        full = await with_flood_retry(
            lambda: client(functions.channels.GetFullChannelRequest(channel)), what="full channel"
        )
        messages, batch = await _scan(
            client, channel, limit=limit, max_scan=max_scan, gap_hours=gap_hours
        )
        _print_batch(batch)
        lo = from_post if from_post is not None else batch.from_post
        hi = to_post if to_post is not None else batch.to_post
        if from_post is not None or to_post is not None:
            print(f"  диапазон задан вручную: {lo}–{hi}")
        if lo < min(m.id for m in messages):
            raise SystemExit(f"--from {lo} is older than the scanned posts; raise --max-scan")
        selected = sorted((m for m in messages if lo <= m.id <= hi), key=lambda m: m.id)
        rows = [message_to_row(m) for m in selected]
        for row in rows:
            if row["media"] and row["media"]["type"] == "video":
                row["media"]["file"] = layout.rel(layout.video(row["post_id"]))
        write_jsonl_atomic(layout.raw_posts, rows)
        kinds = collections.Counter(r["kind"] for r in rows)
        print(f"raw_posts.jsonl: {len(rows)} сообщений {dict(kinds)}")

        try:
            avatar = await _download_avatar(client, channel, layout)
        except Exception as exc:  # noqa: BLE001 - recorded, not fatal
            avatar = None
            errors.append({"post_id": None, "stage": "avatar", "error": f"{type(exc).__name__}: {exc}"})

        lots = [m for m in selected if classify(m.message or "", []) == "lot"]
        with_video = [m for m in lots if m.video and m.document]
        counts = collections.Counter()
        total = len(with_video)
        started = time.monotonic()
        for n, message in enumerate(with_video, 1):
            try:
                status, size = await _download_video(client, message, layout)
                counts[status] += 1
                counts[f"{status}_bytes"] += size
            except Exception as exc:  # noqa: BLE001 - one bad video must not stop the batch
                counts["failed"] += 1
                errors.append(
                    {"post_id": message.id, "stage": "video", "error": f"{type(exc).__name__}: {exc}"}
                )
                print(f"  [{n}/{total}] {message.id}: ОШИБКА {type(exc).__name__}: {exc}")
                continue
            if status == "new" and (counts["new"] % 25 == 0 or n == total):
                rate = counts["new_bytes"] / max(time.monotonic() - started, 1e-6) / 1e6
                print(f"  [{n}/{total}] скачано новых {counts['new']} ({rate:.1f} МБ/с)", flush=True)

    on_disk = [p for p in layout.videos_dir.glob("*.mp4")]
    video_ids = {m.id for m in with_video}
    on_disk_batch = [p for p in on_disk if p.stem.isdigit() and int(p.stem) in video_ids]
    manifest = {
        "schema_version": SCHEMA_VERSION,
        "channel": {
            "id": channel.id,
            "username": channel.username,
            "title": channel.title,
            "about": full.full_chat.about,
            "subscribers": full.full_chat.participants_count,
        },
        "fetched_at": iso(datetime.now(UTC)),
        "range": {
            "from_post": lo,
            "to_post": hi,
            "first_date": rows[0]["date"] if rows else None,
            "last_date": rows[-1]["date"] if rows else None,
            "rule": f"newest run of posts without a pause > {gap_hours} h",
            "manual": from_post is not None or to_post is not None,
            "boundary_found": batch.boundary_found,
            "prev_post": batch.prev_post,
            "prev_date": iso(batch.prev_date),
            "gap_before_hours": batch.gap_before_hours,
            "pauses_inside": batch.pauses_inside,
            "skipped_newer_runs": batch.skipped_newer_runs,
        },
        "counts": {
            "messages": len(rows),
            "lot": kinds["lot"],
            "digest": kinds["digest"],
            "other": kinds["other"],
            "lots_with_video": len(with_video),
            "lots_without_video": len(lots) - len(with_video),
            "videos_on_disk": len(on_disk_batch),
            "videos_new": counts["new"],
            "videos_skipped": counts["skipped"],
            "videos_failed": counts["failed"],
            "videos_bytes_on_disk": sum(p.stat().st_size for p in on_disk_batch),
        },
        "avatar": avatar,
        "guard": {
            "allowed": dict(sorted(readonly_guard.stats["allowed"].items())),
            "blocked": dict(readonly_guard.stats["blocked"]),
        },
        "errors": errors,
    }
    write_json_atomic(layout.manifest, manifest)
    print(
        f"Видео: новых {counts['new']}, уже было {counts['skipped']}, ошибок {counts['failed']}; "
        f"на диске {len(on_disk_batch)}/{len(with_video)} "
        f"({manifest['counts']['videos_bytes_on_disk'] / 1e6:.0f} МБ)"
    )
    print(f"Аватар: {avatar or 'нет'}; ошибок всего: {len(errors)}")
    _print_guard()
    return manifest

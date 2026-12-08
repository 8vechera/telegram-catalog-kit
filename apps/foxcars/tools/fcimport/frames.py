"""Photos from lot videos.

What the videos are (checked by eye on several posts of the 2026-11-29 batch): a slideshow of
the auction photos rendered into a card 1200x1256 — black title bar on top (year/make/model, one or
two lines), the photo in a 4:3 box (x 20..1180, y 110..980 for a one-line title; a two-line title
shrinks it to about x 60..1140, y 170..980), a white info panel at the bottom (price, mileage,
engine, auction date). 15 fps, slides of 2.5 s (37-38 frames) or 4 s, hard cuts, the frames
inside a slide are identical. No intro/outro/logo slides were seen.

Algorithm per video:
1. decode a small grey copy of every frame; a *slide* is a run of >= MIN_SLIDE_FRAMES frames whose
   neighbours differ by <= STATIC_DIFF (mean abs diff, 0..255). Cuts and cross-fades never form
   such runs, so transition frames are never picked. Fallback for slowly zooming videos: split at
   hard cuts (> CUT_DIFF) instead.
2. take the middle frame of every slide at full resolution (one ffmpeg pass, ``select``).
3. crop the photo out of the card. The box is the area that changes between slides (title bar
   and panel are the same on every slide), inset by BOX_INSET px; a one-slide video falls back to
   a single-frame scan (dark title bar, white margins), then to DEFAULT_BOX. Per slide, a centred
   white letter/pillar-box inside the box is trimmed (photos of another aspect ratio).
4. skip uniform (blank) slides, drop near-duplicates by 64-bit dHash, keep at most MAX_PHOTOS in
   slide order; position 0 (the first slide) is the cover.
5. write ``photos/<id>/NN-400.webp`` and ``NN-1080.webp`` (width min(1080, crop width)) and a
   ``frames.json`` with everything needed by ``parse`` and for debugging.
"""

from __future__ import annotations

import collections
import json
import os
import re
import shutil
import statistics
import subprocess
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageStat

from .paths import ImportLayout, read_jsonl, write_json_atomic

FRAMES_VERSION = 1
ANALYSIS_SIZE = (120, 126)
STATIC_DIFF = 1.0
CUT_DIFF = 8.0
MIN_SLIDE_FRAMES = 4
MAX_PHOTOS = 12
DUP_HAMMING = 6
BLANK_STDDEV = 6.0
WEBP_QUALITY = 78
SIZES = (400, 1080)
#: Photo box of the 1200x1256 card (left, top, right, bottom); scaled for other sizes.
DEFAULT_BOX = (20, 110, 1180, 980)
DEFAULT_CARD = (1200, 1256)
#: Pixels cut from each side of a detected box (codec bleed of the white margin).
BOX_INSET = 2
#: A white band on both opposite sides, at least this wide and equal within the tolerance,
#: is a margin around a photo of another aspect ratio.
MARGIN_MIN = 6
MARGIN_TOLERANCE = 6

_VIDEO_RE = re.compile(r"Video: .*?, (\d{2,5})x(\d{2,5})[ ,\[]")
_FPS_RE = re.compile(r"([\d.]+) fps")


def ffmpeg_exe() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


@dataclass(frozen=True, slots=True)
class Probe:
    w: int
    h: int
    fps: float | None


def probe(video: Path, ffmpeg: str) -> Probe:
    proc = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", str(video)], capture_output=True, text=True, errors="replace"
    )
    m = _VIDEO_RE.search(proc.stderr)
    if not m:
        raise RuntimeError("no video stream found")
    fps = _FPS_RE.search(proc.stderr)
    return Probe(int(m.group(1)), int(m.group(2)), float(fps.group(1)) if fps else None)


def analysis_frames(video: Path, ffmpeg: str) -> list[Image.Image]:
    w, h = ANALYSIS_SIZE
    proc = subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-i", str(video),
         "-vf", f"scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-"],
        capture_output=True, check=True,
    )
    size = w * h
    raw = proc.stdout
    return [Image.frombytes("L", (w, h), raw[i : i + size]) for i in range(0, len(raw) - size + 1, size)]


def frame_diffs(frames: list[Image.Image]) -> list[float]:
    """diffs[i] = mean abs difference between frame i-1 and i (diffs[0] = 0)."""
    out = [0.0]
    for prev, cur in zip(frames, frames[1:], strict=False):
        out.append(ImageStat.Stat(ImageChops.difference(prev, cur)).mean[0])
    return out


def find_slides(diffs: list[float]) -> tuple[list[tuple[int, int]], str]:
    """Return slides as (first_frame, last_frame) and the method used."""
    n = len(diffs)
    runs: list[tuple[int, int]] = []
    start = 0
    for i in range(1, n + 1):
        if i == n or diffs[i] > STATIC_DIFF:
            if i - start >= MIN_SLIDE_FRAMES:
                runs.append((start, i - 1))
            start = i
    if runs:
        return runs, "static"
    cuts = [0] + [i for i in range(1, n) if diffs[i] > CUT_DIFF] + [n]
    segs = [(a, b - 1) for a, b in zip(cuts, cuts[1:], strict=False) if b - a >= MIN_SLIDE_FRAMES]
    return segs, "cuts"


def extract_frames(video: Path, ffmpeg: str, indices: list[int], w: int, h: int) -> list[Image.Image]:
    if not indices:
        return []
    expr = "+".join(f"eq(n\\,{i})" for i in indices)
    proc = subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-i", str(video),
         "-vf", f"select='{expr}'", "-fps_mode", "passthrough",
         "-pix_fmt", "rgb24", "-f", "rawvideo", "-"],
        capture_output=True, check=True,
    )
    size = w * h * 3
    raw = proc.stdout
    return [Image.frombytes("RGB", (w, h), raw[i : i + size]) for i in range(0, len(raw) - size + 1, size)]


def default_box(w: int, h: int) -> tuple[int, int, int, int]:
    sx, sy = w / DEFAULT_CARD[0], h / DEFAULT_CARD[1]
    l, t, r, b = DEFAULT_BOX
    return round(l * sx), round(t * sy), round(r * sx), round(b * sy)


def _runs(values: list[float], predicate) -> list[tuple[int, int]]:
    """Maximal runs [start, end) of indices where ``predicate(value)`` holds."""
    runs, start = [], None
    for i, v in enumerate(values + [None]):
        ok = v is not None and predicate(v)
        if ok and start is None:
            start = i
        elif not ok and start is not None:
            runs.append((start, i))
            start = None
    return runs


def _sane(box: tuple[int, int, int, int], w: int, h: int) -> bool:
    left, top, right, bottom = box
    return (right - left) >= 0.4 * w and (bottom - top) >= 0.25 * h


def changing_box(frames: list[Image.Image]) -> tuple[int, int, int, int] | None:
    """Box of the area that changes between slides (= the photo; title bar and panel are static)."""
    if len(frames) < 2:
        return None
    w, h = frames[0].size
    grays = [f.convert("L") for f in frames]
    acc = Image.new("L", (w, h), 0)
    for a, b in zip(grays, grays[1:], strict=False):
        acc = ImageChops.lighter(acc, ImageChops.difference(a, b).point(lambda v: 255 if v > 30 else 0))
    rows = list(acc.resize((1, h), Image.Resampling.BOX).tobytes())
    row_runs = _runs(rows, lambda v: v > 20)  # > ~8 % of the row changed
    if not row_runs:
        return None
    top, bottom = max(row_runs, key=lambda r: r[1] - r[0])
    cols = list(acc.crop((0, top, w, bottom)).resize((w, 1), Image.Resampling.BOX).tobytes())
    col_runs = _runs(cols, lambda v: v > 20)
    if not col_runs:
        return None
    left, right = col_runs[0][0], col_runs[-1][1]
    box = (left + BOX_INSET, top + BOX_INSET, right - BOX_INSET, bottom - BOX_INSET)
    return box if _sane(box, w, h) else None


def static_box(frame: Image.Image) -> tuple[int, int, int, int] | None:
    """Single-frame fallback: dark title bar on top, white margins around the photo."""
    w, h = frame.size
    gray = frame.convert("L")
    dark = list(gray.point(lambda v: 255 if v < 50 else 0).resize((1, h), Image.Resampling.BOX).tobytes())
    white_img = gray.point(lambda v: 255 if v >= 240 else 0)
    white = list(white_img.resize((1, h), Image.Resampling.BOX).tobytes())
    top = 0
    while top < h // 3 and dark[top] > 128:  # title bar rows are mostly dark even with text
        top += 1
    while top < h // 2 and white[top] >= 250:
        top += 1
    bottom = next(
        (y for y in range(top + h // 4, h - 4) if all(v >= 250 for v in white[y : y + 4])), None
    )
    if bottom is None:
        return None
    cols = list(white_img.crop((0, top, w, bottom)).resize((w, 1), Image.Resampling.BOX).tobytes())
    inside = [x for x, v in enumerate(cols) if v < 250]
    if not inside:
        return None
    box = (inside[0] + BOX_INSET, top + BOX_INSET, inside[-1] + 1 - BOX_INSET, bottom - BOX_INSET)
    return box if _sane(box, w, h) else None


def trim_white(frame: Image.Image, box: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    """Shrink ``box`` past fully white rows/columns at its edges (photo narrower than the box)."""
    left, top, right, bottom = box
    crop = frame.crop(box).convert("L").point(lambda v: 255 if v >= 240 else 0)
    cw, ch = crop.size
    rows = list(crop.resize((1, ch), Image.Resampling.BOX).tobytes())
    cols = list(crop.resize((cw, 1), Image.Resampling.BOX).tobytes())
    keep_r = [i for i, v in enumerate(rows) if v < 250]
    keep_c = [i for i, v in enumerate(cols) if v < 250]
    if not keep_r or not keep_c:
        return box

    def centred(first: int, last: int, size: int) -> tuple[int, int]:
        # Only a centred letter/pillar-box is a margin; a white sky on one side is photo content.
        a, b = first, size - 1 - last
        if a >= MARGIN_MIN and b >= MARGIN_MIN and abs(a - b) <= MARGIN_TOLERANCE:
            return a, size - b
        return 0, size

    c0, c1 = centred(keep_c[0], keep_c[-1], cw)
    r0, r1 = centred(keep_r[0], keep_r[-1], ch)
    trimmed = (left + c0, top + r0, left + c1, top + r1)
    w, h = frame.size
    return trimmed if _sane(trimmed, w, h) else box


def dhash(img: Image.Image) -> int:
    small = img.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    px = list(small.tobytes())
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | (px[row * 9 + col] > px[row * 9 + col + 1])
    return bits


def hamming(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def save_variants(photo: Image.Image, out_dir: Path, nn: str) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for target in SIZES:
        width = min(target, photo.width)
        height = round(photo.height * width / photo.width)
        img = photo if width == photo.width else photo.resize((width, height), Image.Resampling.LANCZOS)
        path = out_dir / f"{nn}-{target}.webp"
        tmp = path.with_name(path.name + ".tmp")
        img.save(tmp, "WEBP", quality=WEBP_QUALITY, method=4)
        os.replace(tmp, path)
        result[str(target)] = {"w": width, "h": height, "bytes": path.stat().st_size}
    return result


def process_video(post_id: int, video: Path, out_dir: Path) -> dict[str, Any]:
    """Slides -> photos for one video. Runs in a worker process."""
    started = time.monotonic()
    ffmpeg = ffmpeg_exe()
    info = probe(video, ffmpeg)
    small = analysis_frames(video, ffmpeg)
    diffs = frame_diffs(small)
    slides, method = find_slides(diffs)
    mids = [(a + b) // 2 for a, b in slides]
    frames = extract_frames(video, ffmpeg, mids, info.w, info.h)
    if len(frames) != len(mids):
        raise RuntimeError(f"extracted {len(frames)} frames, expected {len(mids)}")

    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    slide_rows: list[dict[str, Any]] = []
    photos: list[dict[str, Any]] = []
    kept_hashes: list[int] = []
    video_box = changing_box(frames)
    box_source = "changes" if video_box else None
    if video_box is None and frames:
        video_box = static_box(frames[0])
        box_source = "static" if video_box else "default"
    if video_box is None:
        video_box = default_box(info.w, info.h)
    for k, ((a, b), mid, frame) in enumerate(zip(slides, mids, frames, strict=True)):
        box = trim_white(frame, video_box)
        detected = box_source != "default"
        crop = frame.crop(box)
        hsh = dhash(crop)
        stddev = ImageStat.Stat(crop.convert("L")).stddev[0]
        row: dict[str, Any] = {
            "slide": k,
            "frames": [a, b],
            "pick": mid,
            "t": round(mid / info.fps, 2) if info.fps else None,
            "box": list(box),
            "box_detected": detected,
            "dhash": f"{hsh:016x}",
        }
        if stddev < BLANK_STDDEV:
            row["status"] = "blank"
        elif any(hamming(hsh, other) <= DUP_HAMMING for other in kept_hashes):
            row["status"] = "duplicate"
        elif len(photos) >= MAX_PHOTOS:
            row["status"] = "over_limit"
        else:
            position = len(photos)
            nn = f"{position + 1:02d}"
            variants = save_variants(crop, out_dir, nn)
            kept_hashes.append(hsh)
            photos.append(
                {
                    "position": position,
                    "nn": nn,
                    "w": variants["1080"]["w"],
                    "h": variants["1080"]["h"],
                    "w400": variants["400"]["w"],
                    "h400": variants["400"]["h"],
                    "bytes": variants["400"]["bytes"] + variants["1080"]["bytes"],
                    "slide": k,
                    "dhash": row["dhash"],
                }
            )
            row["status"] = "kept"
        slide_rows.append(row)

    result = {
        "version": FRAMES_VERSION,
        "post_id": post_id,
        "video_size": video.stat().st_size,
        "video": {"w": info.w, "h": info.h, "fps": info.fps, "frames": len(small)},
        "method": method,
        "box_source": box_source,
        "video_box": list(video_box),
        "slides": slide_rows,
        "photos": photos,
        "seconds": round(time.monotonic() - started, 2),
    }
    write_json_atomic(out_dir / "frames.json", result)
    return result


def _is_current(out_dir: Path, video: Path) -> bool:
    meta = out_dir / "frames.json"
    if not meta.is_file():
        return False
    try:
        data = json.loads(meta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if data.get("version") != FRAMES_VERSION or data.get("video_size") != video.stat().st_size:
        return False
    return all((out_dir / f"{p['nn']}-{s}.webp").is_file() for p in data["photos"] for s in SIZES)


def run_frames(
    layout: ImportLayout, *, workers: int = 6, force: bool = False, only: list[int] | None = None
) -> dict[str, Any]:
    rows = read_jsonl(layout.raw_posts)
    lots = [r for r in rows if r["kind"] == "lot" and (r.get("media") or {}).get("type") == "video"]
    if only:
        lots = [r for r in lots if r["post_id"] in set(only)]
    todo: list[tuple[int, Path, Path]] = []
    missing_video: list[int] = []
    skipped = 0
    for r in lots:
        pid = r["post_id"]
        video = layout.video(pid)
        out_dir = layout.photo_dir(pid)
        if not video.is_file():
            missing_video.append(pid)
            continue
        if not force and _is_current(out_dir, video):
            skipped += 1
            continue
        todo.append((pid, video, out_dir))
    print(f"frames: видео {len(lots)}, к обработке {len(todo)}, уже готово {skipped}, "
          f"нет файла {len(missing_video)}; процессов {workers}", flush=True)

    errors: list[dict[str, Any]] = []
    started = time.monotonic()
    done = 0
    with ProcessPoolExecutor(max_workers=max(1, workers)) as pool:
        futures = {pool.submit(process_video, pid, video, out): pid for pid, video, out in todo}
        for fut in as_completed(futures):
            pid = futures[fut]
            done += 1
            try:
                fut.result()
            except Exception as exc:  # noqa: BLE001 - recorded, others continue
                errors.append({"post_id": pid, "error": f"{type(exc).__name__}: {exc}"})
                print(f"  {pid}: ОШИБКА {type(exc).__name__}: {exc}", flush=True)
            if done % 100 == 0 or done == len(todo):
                print(f"  [{done}/{len(todo)}] {time.monotonic() - started:.0f} с", flush=True)

    summary = summarize(layout, [r["post_id"] for r in lots])
    summary["errors"] = errors
    summary["missing_video"] = missing_video
    write_json_atomic(layout.frames_summary, summary)
    s = summary
    print(
        f"frames: видео с фото {s['videos_with_photos']}/{s['videos']}, фото всего {s['photos_total']}, "
        f"на видео ср {s['photos_per_video']['mean']} / мин {s['photos_per_video']['min']} / "
        f"макс {s['photos_per_video']['max']}; слайдов ср {s['slides_per_video']['mean']}; "
        f"рамка по умолчанию {s['default_box_slides']} слайдов; дублей {s['status']['duplicate']}, "
        f"пустых {s['status']['blank']}, сверх {MAX_PHOTOS}: {s['status']['over_limit']}; "
        f"размер {s['bytes_total'] / 1e6:.0f} МБ; ошибок {len(errors)}"
    )
    return summary


def summarize(layout: ImportLayout, post_ids: list[int]) -> dict[str, Any]:
    per_video: list[int] = []
    slides: list[int] = []
    status: collections.Counter[str] = collections.Counter()
    methods: collections.Counter[str] = collections.Counter()
    boxes: collections.Counter[str] = collections.Counter()
    box_sources: collections.Counter[str] = collections.Counter()
    default_box_slides = 0
    total_bytes = 0
    cover_hashes: dict[str, list[int]] = collections.defaultdict(list)
    seconds: list[float] = []
    for pid in post_ids:
        meta = layout.photo_dir(pid) / "frames.json"
        if not meta.is_file():
            continue
        data = json.loads(meta.read_text(encoding="utf-8"))
        per_video.append(len(data["photos"]))
        slides.append(len(data["slides"]))
        methods[data["method"]] += 1
        box_sources[str(data.get("box_source"))] += 1
        boxes["x".join(map(str, data["video_box"]))] += 1
        seconds.append(data.get("seconds", 0))
        for row in data["slides"]:
            status[row["status"]] += 1
            if not row["box_detected"]:
                default_box_slides += 1
        for p in data["photos"]:
            total_bytes += p["bytes"]
        if data["photos"]:
            cover_hashes[data["photos"][0]["dhash"]].append(pid)

    def stats(values: list[int]) -> dict[str, Any]:
        if not values:
            return {"mean": 0, "min": 0, "max": 0}
        return {"mean": round(statistics.mean(values), 2), "min": min(values), "max": max(values),
                "hist": dict(sorted(collections.Counter(values).items()))}

    return {
        "videos": len(post_ids),
        "videos_processed": len(per_video),
        "videos_with_photos": sum(1 for v in per_video if v > 0),
        "photos_total": sum(per_video),
        "photos_per_video": stats(per_video),
        "slides_per_video": stats(slides),
        "status": {k: status.get(k, 0) for k in ("kept", "duplicate", "blank", "over_limit")},
        "methods": dict(methods),
        "default_box_slides": default_box_slides,
        "box_sources": dict(box_sources),
        "top_video_boxes": boxes.most_common(8),
        "bytes_total": total_bytes,
        "seconds_per_video_mean": round(statistics.mean(seconds), 2) if seconds else None,
        "same_cover_in_several_posts": {h: ids for h, ids in cover_hashes.items() if len(ids) > 1},
    }

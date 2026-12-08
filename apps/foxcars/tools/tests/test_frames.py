"""Frames: slide detection on synthetic diffs and a tiny synthetic card-style video."""

from __future__ import annotations

import json
import random
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw

from fcimport.frames import dhash, find_slides, ffmpeg_exe, hamming, process_video

W, H = 240, 252
BOX = (8, 30, 232, 198)  # photo box in the synthetic card


def test_find_slides_skips_cuts_and_fades() -> None:
    diffs = [0.0] * 10 + [40.0] + [0.0] * 9 + [12.0, 14.0, 13.0] + [0.0] * 8
    slides, method = find_slides(diffs)
    assert method == "static"
    assert slides == [(0, 9), (10, 19), (22, 30)]


def test_find_slides_falls_back_to_cuts_for_moving_slides() -> None:
    diffs = [0.0] + [1.5] * 9 + [30.0] + [1.5] * 9
    slides, method = find_slides(diffs)
    assert method == "cuts" and slides == [(0, 9), (10, 19)]


def photo(seed: int) -> Image.Image:
    rnd = random.Random(seed)
    img = Image.new("RGB", (BOX[2] - BOX[0], BOX[3] - BOX[1]), tuple(rnd.randrange(256) for _ in range(3)))
    draw = ImageDraw.Draw(img)
    for _ in range(12):
        x0, y0 = rnd.randrange(img.width), rnd.randrange(img.height)
        draw.rectangle((x0, y0, x0 + rnd.randrange(20, 120), y0 + rnd.randrange(20, 90)),
                       fill=tuple(rnd.randrange(256) for _ in range(3)))
    return img


def card(content: Image.Image) -> Image.Image:
    img = Image.new("RGB", (W, H), "white")
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, W, 21), fill=(20, 20, 20))
    draw.text((6, 6), "2001 TEST CAR", fill="white")
    img.paste(content, BOX[:2])
    draw.text((6, 210), "$1 000   12 345", fill="black")
    return img


def test_dhash_distance() -> None:
    a, b = photo(1), photo(2)
    assert hamming(dhash(a), dhash(a)) == 0
    assert hamming(dhash(a), dhash(b)) > 10


def test_process_synthetic_video(tmp_path: Path) -> None:
    frames_dir = tmp_path / "png"
    frames_dir.mkdir()
    seeds = [1, 2, 3, 1]  # last slide repeats the first -> duplicate
    n = 0
    for seed in seeds:
        img = card(photo(seed))
        for _ in range(10):
            img.save(frames_dir / f"{n:04d}.png")
            n += 1
    video = tmp_path / "7.mp4"
    subprocess.run(
        [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y", "-framerate", "15",
         "-i", str(frames_dir / "%04d.png"), "-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv444p",
         str(video)],
        check=True,
    )
    out = tmp_path / "photos" / "7"
    result = process_video(7, video, out)
    assert result["method"] == "static"
    assert [s["status"] for s in result["slides"]] == ["kept", "kept", "kept", "duplicate"]
    assert result["box_source"] == "changes"
    left, top, right, bottom = result["video_box"]
    assert abs(left - BOX[0]) <= 3 and abs(top - BOX[1]) <= 3
    assert abs(right - BOX[2]) <= 3 and abs(bottom - BOX[3]) <= 3
    assert [p["nn"] for p in result["photos"]] == ["01", "02", "03"]
    assert result["photos"][0]["position"] == 0
    for nn in ("01", "02", "03"):
        small = Image.open(out / f"{nn}-400.webp")
        big = Image.open(out / f"{nn}-1080.webp")
        assert big.width == right - left  # narrower than 1080 -> kept at source width
        assert small.width == min(400, big.width)
    meta = json.loads((out / "frames.json").read_text(encoding="utf-8"))
    assert meta["post_id"] == 7 and len(meta["photos"]) == 3

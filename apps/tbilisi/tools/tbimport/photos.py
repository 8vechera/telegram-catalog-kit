"""Channel photos (``posts/<message_id>/NN.jpg``) → ``photos/<listing id>/NN-400.webp`` and ``NN-1080.webp``.

Width = min(target, original) — never upscaled; EXIF orientation applied, metadata (EXIF/GPS) not copied.
Same quality settings as FoxCars. Idempotent: existing outputs newer than the source are reused.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from .schema import PHOTO_SIZES

WEBP_QUALITY = 78
MAX_BYTES = 1_048_576  # bucket file_size_limit


class PhotoError(ValueError):
    pass


def _fresh(outputs: list[Path], src: Path) -> bool:
    src_mtime = src.stat().st_mtime
    return all(p.is_file() and p.stat().st_mtime >= src_mtime for p in outputs)


def convert(src: Path, out_dir: Path, nn: str, *, force: bool = False) -> dict[str, Any]:
    """Write ``<nn>-400.webp`` and ``<nn>-1080.webp``; return ``{"w", "h"}`` of the 1080 file + byte sizes."""
    if not src.is_file():
        raise PhotoError(f"нет файла {src}")
    outputs = [out_dir / f"{nn}-{size}.webp" for size in PHOTO_SIZES]
    reused = not force and _fresh(outputs, src)
    if not reused:
        out_dir.mkdir(parents=True, exist_ok=True)
        with Image.open(src) as im:
            img = ImageOps.exif_transpose(im).convert("RGB")
        for size, path in zip(PHOTO_SIZES, outputs):
            width = min(size, img.width)
            height = max(1, round(img.height * width / img.width))
            variant = img if width == img.width else img.resize((width, height), Image.Resampling.LANCZOS)
            tmp = path.with_name(path.name + ".tmp")
            variant.save(tmp, "WEBP", quality=WEBP_QUALITY, method=4)
            os.replace(tmp, path)
    sizes = {}
    for size, path in zip(PHOTO_SIZES, outputs):
        nbytes = path.stat().st_size
        if nbytes > MAX_BYTES:
            raise PhotoError(f"{path.name}: {nbytes} байт > лимита бакета {MAX_BYTES}")
        sizes[size] = nbytes
    with Image.open(outputs[-1]) as big:
        w, h = big.size
    return {"w": w, "h": h, "bytes": sizes, "reused": reused}

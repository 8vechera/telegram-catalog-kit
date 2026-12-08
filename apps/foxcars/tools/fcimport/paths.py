"""Filesystem layout of ``apps/foxcars/_import/`` (see ``apps/foxcars/DATA-CONTRACT.md``)."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parents[1]
APP_DIR = TOOLS_DIR.parent
DEFAULT_IMPORT_DIR = APP_DIR / "_import"


@dataclass(frozen=True, slots=True)
class ImportLayout:
    root: Path

    @property
    def manifest(self) -> Path:
        return self.root / "manifest.json"

    @property
    def raw_posts(self) -> Path:
        return self.root / "raw_posts.jsonl"

    @property
    def channel_dir(self) -> Path:
        return self.root / "channel"

    @property
    def avatar(self) -> Path:
        return self.channel_dir / "avatar.jpg"

    @property
    def videos_dir(self) -> Path:
        return self.root / "videos"

    @property
    def photos_dir(self) -> Path:
        return self.root / "photos"

    @property
    def cars(self) -> Path:
        return self.root / "cars.json"

    @property
    def parse_report(self) -> Path:
        return self.root / "parse_report.md"

    @property
    def frames_summary(self) -> Path:
        return self.root / "frames_summary.json"

    @property
    def vpic(self) -> Path:
        """Cache of NHTSA vPIC decodes (body type by partial VIN)."""
        return self.root / "vpic.json"

    @property
    def review(self) -> Path:
        return self.root / "review.html"

    def video(self, post_id: int) -> Path:
        return self.videos_dir / f"{post_id}.mp4"

    def photo_dir(self, post_id: int) -> Path:
        return self.photos_dir / str(post_id)

    def rel(self, path: Path) -> str:
        """Path relative to the import root, with forward slashes (as stored in JSON)."""
        return path.relative_to(self.root).as_posix()


def write_json_atomic(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def write_text_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def write_jsonl_atomic(path: Path, rows: list[dict[str, Any]]) -> None:
    write_text_atomic(path, "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))

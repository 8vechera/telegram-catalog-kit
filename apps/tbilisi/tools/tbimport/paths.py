"""Filesystem layout of ``apps/tbilisi/_import/`` (git-ignored: real client data never goes into the repo)."""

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

    # --- inputs -------------------------------------------------------------------------------------------
    @property
    def lots(self) -> Path:
        """Channel export: one dict per post (made by the export script in ``_import/``)."""
        return self.root / "lots.json"

    @property
    def translations(self) -> Path:
        """en/ka (and ru overrides) per listing — written by hand, consumed by ``prepare``."""
        return self.root / "translations.json"

    @property
    def channel_meta(self) -> Path:
        """Optional: channel username/contacts — used only to make sure they never leak into our data."""
        return self.root / "channel" / "meta.json"

    # --- outputs ------------------------------------------------------------------------------------------
    @property
    def translations_todo(self) -> Path:
        return self.root / "translations.todo.json"

    @property
    def listings(self) -> Path:
        """Exactly the rows the frontend reads (DATA-CONTRACT.md) + districts."""
        return self.root / "listings.json"

    @property
    def sources(self) -> Path:
        """Private per-listing source info (post id/date/url) — written to the DB, never sent to the browser."""
        return self.root / "sources.json"

    @property
    def report(self) -> Path:
        return self.root / "prepare_report.md"

    @property
    def photos_dir(self) -> Path:
        return self.root / "photos"

    @property
    def maplinks(self) -> Path:
        """Cache: short Google Maps link → resolved URL."""
        return self.root / "maplinks.json"

    @property
    def push_sql(self) -> Path:
        return self.root / "push.sql"

    @property
    def objects_state(self) -> Path:
        """What is already in the bucket: object name → sha256."""
        return self.root / "supabase_objects.json"

    def photo_file(self, path: str, size: int) -> Path:
        """DB photo path ``123/01`` → ``_import/photos/123/01-400.webp``."""
        return self.photos_dir / f"{path}-{size}.webp"


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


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

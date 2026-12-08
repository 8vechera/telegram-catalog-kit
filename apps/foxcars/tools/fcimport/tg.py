"""Telethon client factory (guarded, read-only) and FloodWait-aware retry helper.

Secrets: ``TG_API_ID``/``TG_API_HASH`` from ``~/.secrets/mniid-report.env``; the session file is
``~/.secrets/telegram/foxcars-import.session``. Nothing secret is ever printed or logged.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator, Awaitable, Callable
from pathlib import Path
from typing import TypeVar

from telethon import TelegramClient, errors

from .readonly_guard import install_guard

ENV_FILE = Path.home() / ".secrets" / "mniid-report.env"
SESSION_PATH = Path.home() / ".secrets" / "telegram" / "foxcars-import"  # Telethon adds .session
CHANNEL = "FoxCars_katalog"
FLOOD_SLEEP_THRESHOLD = 120
FLOOD_MAX_RETRIES = 5

T = TypeVar("T")


class SetupError(RuntimeError):
    """Missing secrets / unauthorized session. Message never contains secret values."""


def read_env(path: Path = ENV_FILE) -> dict[str, str]:
    """Parse a KEY=VALUE file (comments and blank lines skipped)."""
    if not path.is_file():
        raise SetupError(f"secrets file not found: {path}")
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def make_client() -> TelegramClient:
    """Create the guarded client (not connected yet)."""
    env = read_env()
    try:
        api_id = int(env["TG_API_ID"])
        api_hash = env["TG_API_HASH"]
    except (KeyError, ValueError) as exc:
        raise SetupError("TG_API_ID / TG_API_HASH missing or invalid in the secrets file") from exc
    if not SESSION_PATH.with_suffix(".session").is_file():
        raise SetupError("session file foxcars-import.session not found in ~/.secrets/telegram")
    client = TelegramClient(
        str(SESSION_PATH),
        api_id,
        api_hash,
        receive_updates=False,
        flood_sleep_threshold=FLOOD_SLEEP_THRESHOLD,
    )
    return install_guard(client)


@contextlib.asynccontextmanager
async def connected_client() -> AsyncIterator[TelegramClient]:
    """Connect without ``start()`` (it would ask for a phone) and require an authorized session."""
    client = make_client()
    await client.connect()
    try:
        if not await client.is_user_authorized():
            raise SetupError("session is not authorized; re-login is needed (not done by this tool)")
        yield client
    finally:
        await client.disconnect()


async def with_flood_retry(
    factory: Callable[[], Awaitable[T]], *, what: str, log: Callable[[str], None] = print
) -> T:
    """Run ``factory()``; on FloodWait longer than the client threshold sleep seconds+5 and retry."""
    for attempt in range(1, FLOOD_MAX_RETRIES + 1):
        try:
            return await factory()
        except errors.FloodWaitError as exc:
            if attempt == FLOOD_MAX_RETRIES:
                raise
            wait = int(exc.seconds) + 5
            log(f"FloodWait {exc.seconds}s on {what}: sleeping {wait}s (attempt {attempt})")
            await asyncio.sleep(wait)
    raise AssertionError("unreachable")

"""Static check: the tool sources never reference Telegram write/mark-read APIs.

Scans every ``*.py`` under ``tools/`` except ``.venv`` and ``tests`` (the guard tests have to
build forbidden requests on purpose, offline). Any call, attribute, name or ``getattr`` string
with a forbidden name fails the test.
"""

from __future__ import annotations

import ast
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parents[1]

FORBIDDEN = frozenset(
    {
        # high-level TelegramClient methods that write or mark as read
        "send_message", "send_file", "edit_message", "delete_messages", "forward_messages",
        "send_read_acknowledge", "mark_read", "pin_message", "unpin_message", "send_reaction",
        "delete_dialog", "edit_admin", "edit_permissions", "kick_participant", "action",
        "edit_folder", "upload_file",
        # raw TL requests
        "JoinChannelRequest", "ReadHistoryRequest", "SendMessageRequest", "SendMediaRequest",
        "ForwardMessagesRequest", "DeleteMessagesRequest", "EditMessageRequest",
        "GetMessagesViewsRequest", "ReadMessageContentsRequest", "SetTypingRequest",
        "ImportChatInviteRequest", "LeaveChannelRequest",
    }
)


def source_files() -> list[Path]:
    out = []
    for path in TOOLS_DIR.rglob("*.py"):
        rel = path.relative_to(TOOLS_DIR).parts
        if rel[0] in {".venv", "tests"} or "__pycache__" in rel:
            continue
        out.append(path)
    return sorted(out)


def violations(source: str, filename: str = "<src>") -> list[str]:
    found = []
    for node in ast.walk(ast.parse(source, filename)):
        name = None
        if isinstance(node, ast.Attribute):
            name = node.attr
        elif isinstance(node, ast.Name):
            name = node.id
        elif isinstance(node, ast.alias):
            name = node.asname or node.name.rsplit(".", 1)[-1]
        elif (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in {"getattr", "setattr", "hasattr"}
            and len(node.args) >= 2
            and isinstance(node.args[1], ast.Constant)
        ):
            name = node.args[1].value
        if name in FORBIDDEN:
            found.append(f"{filename}:{getattr(node, 'lineno', '?')}: {name}")
    return found


def test_sources_found() -> None:
    names = {p.name for p in source_files()}
    assert {"foxcars_import.py", "fetch.py", "readonly_guard.py", "tg.py"} <= names


def test_no_write_calls_in_sources() -> None:
    problems = []
    for path in source_files():
        problems += violations(path.read_text(encoding="utf-8"), str(path.relative_to(TOOLS_DIR)))
    assert problems == []


def test_scanner_catches_violations() -> None:
    bad = (
        "from telethon.tl.functions.channels import JoinChannelRequest\n"
        "async def f(client):\n"
        "    await client.send_message('me', 'x')\n"
        "    await client(functions.messages.ReadHistoryRequest(peer, 0))\n"
        "    getattr(client, 'mark_read')()\n"
        "    sender = client.send_read_acknowledge\n"
    )
    found = violations(bad)
    for name in ("JoinChannelRequest", "send_message", "ReadHistoryRequest", "mark_read",
                 "send_read_acknowledge"):
        assert any(name in v for v in found), name

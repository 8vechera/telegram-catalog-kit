"""The guard must stop writing/marking requests before they reach the network (no network here)."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from telethon import TelegramClient
from telethon.network.mtprotosender import MTProtoSender
from telethon.sessions import StringSession
from telethon.tl import functions, types
from telethon.tl.alltlobjects import LAYER

from fcimport.readonly_guard import (
    ALLOWED,
    ReadOnlyViolation,
    check_request,
    install_guard,
    is_installed,
    stats,
)

FAKE_HASH = "0" * 32


def run(coro_factory: Callable[[TelegramClient], Awaitable[Any]], *, guard: bool = True) -> Any:
    """Build an offline client inside a fresh loop and run ``coro_factory(client)``."""

    async def main() -> Any:
        client = TelegramClient(StringSession(), 1, FAKE_HASH, receive_updates=False)
        if guard:
            install_guard(client)
        return await coro_factory(client)

    return asyncio.run(main())


PEER = types.InputPeerEmpty()
CHANNEL = types.InputChannelEmpty()

BLOCKED = [
    functions.messages.SendMessageRequest(peer=PEER, message="x"),
    functions.channels.ReadHistoryRequest(channel=CHANNEL, max_id=0),
    functions.channels.JoinChannelRequest(channel=CHANNEL),
    functions.messages.GetMessagesViewsRequest(peer=PEER, id=[1], increment=True),
    functions.messages.GetMessagesViewsRequest(peer=PEER, id=[1], increment=False),
    functions.messages.ReadHistoryRequest(peer=PEER, max_id=0),
    functions.messages.ReadMessageContentsRequest(id=[1]),
    functions.messages.SetTypingRequest(peer=PEER, action=types.SendMessageTypingAction()),
    functions.messages.ForwardMessagesRequest(from_peer=PEER, id=[1], to_peer=PEER),
    functions.messages.DeleteMessagesRequest(id=[1]),
    functions.messages.EditMessageRequest(peer=PEER, id=1, message="x"),
    functions.account.UpdateProfileRequest(first_name="x"),
    functions.account.UpdateStatusRequest(offline=False),
]


@pytest.mark.parametrize("request_obj", BLOCKED, ids=lambda r: type(r).__name__)
def test_client_call_blocks_before_sending(request_obj: Any) -> None:
    before = stats["blocked"][type(request_obj).__name__]
    with pytest.raises(ReadOnlyViolation):
        run(lambda client: client(request_obj))
    assert stats["blocked"][type(request_obj).__name__] == before + 1


@pytest.mark.parametrize("request_obj", BLOCKED[:4], ids=lambda r: type(r).__name__)
def test_sender_level_blocks_even_without_client_wrapper(request_obj: Any) -> None:
    """Direct ``sender.send`` (connect/exported/CDN paths) is checked too, on any sender."""

    async def scenario(client: TelegramClient) -> None:
        other = TelegramClient(StringSession(), 1, FAKE_HASH)  # e.g. a CDN client: not wrapped
        for sender in (client._sender, other._sender, MTProtoSender(None, loggers=client._log)):
            with pytest.raises(ReadOnlyViolation):
                sender.send(request_obj)

    run(scenario)


def test_wrappers_are_unwrapped() -> None:
    inner = functions.messages.SendMessageRequest(peer=PEER, message="x")
    init = functions.InitConnectionRequest(
        api_id=1, device_model="d", system_version="s", app_version="a",
        system_lang_code="en", lang_pack="", lang_code="en", query=inner,
    )
    with pytest.raises(ReadOnlyViolation):
        check_request(functions.InvokeWithLayerRequest(LAYER, init))
    with pytest.raises(ReadOnlyViolation):
        check_request(functions.InvokeWithoutUpdatesRequest(inner))
    # the real connect() request is allowed
    init.query = functions.help.GetConfigRequest()
    check_request(functions.InvokeWithLayerRequest(LAYER, init))


def test_list_with_one_bad_request_is_blocked() -> None:
    with pytest.raises(ReadOnlyViolation):
        check_request([functions.help.GetConfigRequest(), BLOCKED[0]])


def test_allowed_request_passes_guard_and_fails_only_on_network() -> None:
    with pytest.raises(ConnectionError):
        run(lambda client: client(functions.help.GetConfigRequest()))


def test_whitelist_contains_only_reading_requests() -> None:
    names = {cls.__name__ for cls in ALLOWED}
    for prefix in ("Send", "Edit", "Delete", "Forward", "Join", "Read", "Set", "Update", "Save"):
        assert not [n for n in names if n.startswith(prefix)], prefix
    assert functions.messages.GetMessagesViewsRequest not in ALLOWED


def test_install_is_idempotent_and_reported() -> None:
    def scenario(client: TelegramClient) -> Any:
        first = client._call
        install_guard(client)
        assert client._call is first
        assert is_installed(client)

        async def noop() -> None:
            return None

        return noop()

    run(scenario)


def test_unguarded_client_is_still_covered_by_class_patch() -> None:
    """Once any guard is installed, even a client without install_guard cannot send writes."""
    run(lambda client: asyncio.sleep(0))  # ensures the class patch is in place
    with pytest.raises(ReadOnlyViolation):
        run(lambda client: client(BLOCKED[0]), guard=False)

"""Read-only guard for Telethon 1.46: only whitelisted *reading* TL requests may leave the process.

Why two layers (checked against the Telethon 1.46.0 sources):

* ``TelegramClient.__call__`` -> ``self._call(self._sender, request)`` is the entry for every
  high-level method (``get_messages``, ``get_entity``, ``download_media`` ...). File downloads also
  go through ``client._call(sender, GetFileRequest)``, where ``sender`` may be a borrowed sender of
  another DC, and CDN downloads go through ``cdn_client._call`` of a *new* client instance.
* A few paths skip ``_call`` and use ``MTProtoSender.send`` directly: ``connect()`` sends
  ``InvokeWithLayer(InitConnection(help.GetConfig))``, ``_create_exported_sender`` sends
  ``InvokeWithLayer(InitConnection(auth.ImportAuthorization))``, keep-alive sends ``Ping``.

So the guard (1) wraps ``client._call`` on the instance (early, clear error before any
resolving) and (2) patches ``MTProtoSender.send`` on the *class*, which every sender of the
process uses: the main one, exported DC senders and the senders of CDN clients. Wrapper
requests (``InvokeWithLayer``, ``InitConnection``, ``InvokeWithoutUpdates``) are unwrapped and
the innermost request is checked against ``ALLOWED``. Anything else raises
:class:`ReadOnlyViolation` *before* it is queued for sending.

Not covered (and not account actions): the plain-text DH handshake that creates an auth key
for a new DC (``MTProtoPlainSender``) and service acks queued internally by the sender.

Explicitly never allowed (not in the whitelist): any ``Send*``/``Edit*``/``Delete*``/
``Forward*``, ``messages.ReadHistory``/``channels.ReadHistory``, ``messages.GetMessagesViews``
(with or without ``increment``), ``channels.JoinChannel``, ``messages.ReadMessageContents``,
``messages.SetTyping``, any ``account.*``.
"""

from __future__ import annotations

import collections
import functools
from typing import Any

from telethon import TelegramClient
from telethon.network.mtprotosender import MTProtoSender
from telethon.tl import functions
from telethon.tl.tlobject import TLRequest

__all__ = [
    "ALLOWED",
    "ReadOnlyViolation",
    "check_request",
    "install_guard",
    "innermost",
    "stats",
]


class ReadOnlyViolation(RuntimeError):
    """A non-whitelisted Telegram request was about to be sent."""


#: Wrapper requests whose ``.query`` is what really runs on the server.
_WRAPPERS: tuple[type[TLRequest], ...] = (
    functions.InvokeWithLayerRequest,
    functions.InitConnectionRequest,
    functions.InvokeWithoutUpdatesRequest,
)

#: Whitelist of reading requests (innermost type), each with the reason it is needed.
ALLOWED: dict[type[TLRequest], str] = {
    # connection plumbing done by Telethon itself
    functions.help.GetConfigRequest: "connect(): InitConnection query; DC list",
    functions.help.GetCdnConfigRequest: "CDN downloads: CDN DC public keys",
    functions.PingRequest: "keep-alive",
    functions.PingDelayDisconnectRequest: "keep-alive",
    functions.auth.ExportAuthorizationRequest: "download from another DC: export auth",
    functions.auth.ImportAuthorizationRequest: "download from another DC: import auth there",
    functions.updates.GetStateRequest: "is_user_authorized() and login state init",
    functions.updates.GetDifferenceRequest: "Telethon login/update-state init (reads only)",
    functions.users.GetUsersRequest: "get_me() / whoami",
    # channel and messages
    functions.contacts.ResolveUsernameRequest: "@FoxCars_katalog -> channel entity",
    functions.channels.GetChannelsRequest: "channel entity refresh",
    functions.channels.GetFullChannelRequest: "about + subscribers count",
    functions.messages.GetHistoryRequest: "iterate channel posts",
    functions.channels.GetMessagesRequest: "posts by id / file-reference refresh",
    functions.messages.GetMessagesRequest: "posts by id (non-channel fallback)",
    # files
    functions.upload.GetFileRequest: "download video / avatar chunks",
    functions.upload.GetCdnFileRequest: "download chunks from Telegram CDN",
    functions.upload.GetCdnFileHashesRequest: "verify CDN chunks",
    functions.upload.ReuploadCdnFileRequest: "ask Telegram to refill its CDN cache",
}

#: Counters for the report: allowed request names and blocked ones.
stats: dict[str, collections.Counter[str]] = {
    "allowed": collections.Counter(),
    "blocked": collections.Counter(),
}

_PATCH_MARK = "_foxcars_readonly_guard"


def innermost(request: Any) -> Any:
    """Strip Telethon/MTProto wrapper requests and return the request that does the work."""
    seen = 0
    while isinstance(request, _WRAPPERS):
        request = request.query
        seen += 1
        if seen > 8:  # pathological nesting
            break
    return request


def check_request(request: Any) -> None:
    """Raise :class:`ReadOnlyViolation` unless every (inner) request is whitelisted."""
    items = list(request) if isinstance(request, (list, tuple)) else [request]
    if not items:
        raise ReadOnlyViolation("empty request list")
    for item in items:
        inner = innermost(item)
        name = type(inner).__name__
        if type(inner) not in ALLOWED:
            stats["blocked"][name] += 1
            raise ReadOnlyViolation(f"blocked non-whitelisted Telegram request: {name}")
        stats["allowed"][name] += 1


def _patch_sender_class() -> None:
    """Patch ``MTProtoSender.send`` once per process (idempotent)."""
    if getattr(MTProtoSender.send, _PATCH_MARK, False):
        return
    original = MTProtoSender.send

    @functools.wraps(original)
    def guarded_send(self: MTProtoSender, request: Any, ordered: bool = False) -> Any:
        check_request(request)
        return original(self, request, ordered=ordered)

    setattr(guarded_send, _PATCH_MARK, True)
    MTProtoSender.send = guarded_send  # type: ignore[method-assign]


def install_guard(client: TelegramClient) -> TelegramClient:
    """Install both guard layers on ``client`` (call before ``connect()``). Returns the client."""
    _patch_sender_class()
    if getattr(client, _PATCH_MARK, False):
        return client

    original_call = client._call

    async def guarded_call(
        sender: Any, request: Any, ordered: bool = False, flood_sleep_threshold: Any = None
    ) -> Any:
        check_request(request)
        return await original_call(
            sender, request, ordered=ordered, flood_sleep_threshold=flood_sleep_threshold
        )

    client._call = guarded_call  # type: ignore[method-assign]

    # CDN downloads build a fresh client of the same class: guard it too.
    original_cdn = client._get_cdn_client

    async def guarded_cdn_client(cdn_redirect: Any) -> Any:
        return install_guard(await original_cdn(cdn_redirect))

    client._get_cdn_client = guarded_cdn_client  # type: ignore[method-assign]
    setattr(client, _PATCH_MARK, True)
    return client


def is_installed(client: TelegramClient) -> bool:
    """True if both layers are active for ``client``."""
    return bool(getattr(client, _PATCH_MARK, False)) and bool(
        getattr(MTProtoSender.send, _PATCH_MARK, False)
    )

"""Coordinates from Google Maps links.

The channel's "📍 address" links are of several kinds:

* a pin — ``…/place/…/data=…!3d41.72!4d44.75``, ``?q=41.72,44.75``, ``?api=1&query=41.72,44.75``,
  ``/search/41.72,+44.75`` → exact point;
* a map view only — ``…/@41.72,44.75,17z`` → the centre of the screen, approximate;
* a text search — ``?api=1&query=ул. Примерная 12, Сабуртало, Tbilisi`` → no coordinates at all (Google geocodes
  it on open). ``prepare`` then falls back to a manual location in translations.json or the district centre;
* a short link — ``maps.app.goo.gl/…``, ``goo.gl/maps/…`` → resolved over HTTP (redirects only, cached),
  then parsed as above. Only these are fetched; nothing else goes to the network.
"""

from __future__ import annotations

import re
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Callable

SHORT_HOSTS = ("maps.app.goo.gl", "goo.gl", "g.co")
USER_AGENT = "catalog-kit-import/0.1"
#: radius for "map view" links (the screen centre is near the place, not on it)
VIEW_RADIUS_M = 300

_NUM = r"(-?\d{1,3}(?:\.\d+)?)"
_PAIR_RE = re.compile(rf"^\s*{_NUM}\s*,\s*\+?{_NUM}\s*$")
_PIN_RE = re.compile(rf"!3d{_NUM}!4d{_NUM}")
_PATH_PAIR_RE = re.compile(rf"/(?:search|place)/{_NUM}\s*,\s*\+?{_NUM}(?:[/?@]|$)")
_VIEW_RE = re.compile(rf"@{_NUM},{_NUM}(?:,[\d.]+[zm])?")


@dataclass(frozen=True, slots=True)
class Coords:
    lat: float
    lng: float
    exact: bool


def _valid(lat: float, lng: float) -> bool:
    return -90 <= lat <= 90 and -180 <= lng <= 180 and not (lat == 0 and lng == 0)


def _pair(text: str) -> tuple[float, float] | None:
    m = _PAIR_RE.match(text)
    if not m:
        return None
    lat, lng = float(m.group(1)), float(m.group(2))
    return (lat, lng) if _valid(lat, lng) else None


def is_google_maps(url: str) -> bool:
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    return host.startswith(("google.", "www.google.", "maps.google.")) or is_short_link(url)


def is_short_link(url: str) -> bool:
    parts = urllib.parse.urlsplit(url)
    host = (parts.hostname or "").lower()
    if host == "goo.gl":
        return parts.path.startswith("/maps")
    if host == "g.co":
        return parts.path.startswith("/kgs")
    return host in SHORT_HOSTS


def coords_from_url(url: str) -> Coords | None:
    """Coordinates written in a (full) Google Maps URL, or None for a text search / unknown link."""
    if not url:
        return None
    unquoted = urllib.parse.unquote(url)
    m = _PIN_RE.search(unquoted)
    if m and _valid(float(m.group(1)), float(m.group(2))):
        return Coords(float(m.group(1)), float(m.group(2)), exact=True)
    parts = urllib.parse.urlsplit(url)
    query = urllib.parse.parse_qs(parts.query)
    for key in ("q", "query", "destination", "daddr"):
        for value in query.get(key, []):
            pair = _pair(value)
            if pair:
                return Coords(*pair, exact=True)
    m = _PATH_PAIR_RE.search(urllib.parse.unquote(parts.path))
    if m and _valid(float(m.group(1)), float(m.group(2))):
        return Coords(float(m.group(1)), float(m.group(2)), exact=True)
    for key in ("ll", "center", "sll"):
        for value in query.get(key, []):
            pair = _pair(value)
            if pair:
                return Coords(*pair, exact=False)
    m = _VIEW_RE.search(unquoted)
    if m and _valid(float(m.group(1)), float(m.group(2))):
        return Coords(float(m.group(1)), float(m.group(2)), exact=False)
    return None


def search_text(url: str) -> str | None:
    """The address of a text-search link (``?api=1&query=…``), for reports."""
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
    for key in ("query", "q"):
        for value in query.get(key, []):
            if value.strip() and not _pair(value):
                return value.strip()
    return None


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001 — urllib signature
        return None


Fetcher = Callable[[str], str | None]


def fetch_location_header(url: str, timeout: float = 15) -> str | None:
    """One request without following redirects; returns the ``Location`` header (or None)."""
    opener = urllib.request.build_opener(_NoRedirect)
    req = urllib.request.Request(url, method="GET", headers={"User-Agent": USER_AGENT})
    try:
        with opener.open(req, timeout=timeout) as resp:
            return resp.headers.get("Location")
    except urllib.error.HTTPError as e:
        if 300 <= e.code < 400:
            return e.headers.get("Location")
        return None
    except urllib.error.URLError:
        return None


def resolve_short_link(url: str, fetch: Fetcher = fetch_location_header, max_hops: int = 5) -> str | None:
    """Follow redirects of a short link until a full Google Maps URL (or give up → None)."""
    current = url
    for _ in range(max_hops):
        nxt = fetch(current)
        if not nxt:
            return None
        current = urllib.parse.urljoin(current, nxt)
        if not is_short_link(current):
            return current
    return None

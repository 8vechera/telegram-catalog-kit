"""Google Maps links → coordinates (invented coordinates/addresses)."""

from __future__ import annotations

from tbimport.gmaps import Coords, coords_from_url, is_short_link, resolve_short_link, search_text


def test_text_search_link_has_no_coordinates() -> None:
    url = "https://www.google.com/maps/search/?api=1&query=%D1%83%D0%BB.%20%D0%A2%D0%B5%D1%81%D1%82%2012%2C%20Tbilisi"
    assert coords_from_url(url) is None
    assert search_text(url) == "ул. Тест 12, Tbilisi"


def test_pin_forms_are_exact() -> None:
    assert coords_from_url("https://www.google.com/maps/place/X/@41.70,44.70,17z/data=!3m1!4b1!4m6!3m5!3d41.7123!4d44.7456") \
        == Coords(41.7123, 44.7456, exact=True)
    assert coords_from_url("https://maps.google.com/?q=41.7123,44.7456") == Coords(41.7123, 44.7456, True)
    assert coords_from_url("https://www.google.com/maps/search/?api=1&query=41.7123%2C44.7456") == Coords(41.7123, 44.7456, True)
    assert coords_from_url("https://www.google.com/maps/search/41.7123,+44.7456?entry=tts") == Coords(41.7123, 44.7456, True)
    assert coords_from_url("https://www.google.com/maps/dir/?api=1&destination=41.7,44.8") == Coords(41.7, 44.8, True)


def test_view_only_is_approximate() -> None:
    assert coords_from_url("https://www.google.com/maps/@41.7123,44.7456,16z") == Coords(41.7123, 44.7456, exact=False)
    assert coords_from_url("https://maps.google.com/?ll=41.71,44.74&z=15") == Coords(41.71, 44.74, exact=False)


def test_garbage_and_out_of_range() -> None:
    assert coords_from_url("") is None
    assert coords_from_url("https://example.com/") is None
    assert coords_from_url("https://maps.google.com/?q=191.0,44.0") is None
    assert coords_from_url("https://maps.google.com/?q=0,0") is None


def test_short_links() -> None:
    assert is_short_link("https://maps.app.goo.gl/AbCdEf123")
    assert is_short_link("https://goo.gl/maps/AbCdEf123")
    assert not is_short_link("https://goo.gl/other")
    assert not is_short_link("https://www.google.com/maps/@41.7,44.7,16z")


def test_resolve_short_link_follows_redirects_without_network() -> None:
    hops = {
        "https://maps.app.goo.gl/AbC": "https://goo.gl/maps/Def",
        "https://goo.gl/maps/Def": "https://www.google.com/maps/place/x/data=!3d41.7!4d44.8",
    }
    final = resolve_short_link("https://maps.app.goo.gl/AbC", fetch=hops.get)
    assert final == "https://www.google.com/maps/place/x/data=!3d41.7!4d44.8"
    assert resolve_short_link("https://maps.app.goo.gl/Dead", fetch=lambda _u: None) is None
    loop = resolve_short_link("https://maps.app.goo.gl/L", fetch=lambda _u: "https://maps.app.goo.gl/L")
    assert loop is None

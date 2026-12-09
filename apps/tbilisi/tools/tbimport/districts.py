"""Districts: the same list as ``supabase/migrations/*_reference_data.sql`` (a test keeps them equal) plus what
only the import needs — channel hashtag aliases and the radius of the "approximate location" circle when a
listing falls back to the district centre.

Adding a district: a row here + a new migration with the same values (the test fails until both match).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True, slots=True)
class District:
    slug: str
    parent_slug: str | None
    ru: str
    en: str
    ka: str
    lat: float
    lng: float
    sort_order: int
    radius_m: int  # fallback circle when only the district is known
    aliases: tuple[str, ...] = ()

    def row(self) -> dict[str, Any]:
        """Exactly the frontend row (``districts?select=slug,parent_slug,name,lat,lng,sort_order``)."""
        return {
            "slug": self.slug,
            "parent_slug": self.parent_slug,
            "name": {"ru": self.ru, "en": self.en, "ka": self.ka},
            "lat": self.lat,
            "lng": self.lng,
            "sort_order": self.sort_order,
        }


# Centres are approximate (±1 km). Sub-districts (parent_slug) are the neighbourhoods the channel tags.
DISTRICTS: tuple[District, ...] = (
    District("mtatsminda", None, "Мтацминда", "Mtatsminda", "მთაწმინდა", 41.6950, 44.7930, 10, 1500),
    District("vake", None, "Ваке", "Vake", "ვაკე", 41.7085, 44.7590, 20, 1500),
    District("saburtalo", None, "Сабуртало", "Saburtalo", "საბურთალო", 41.7280, 44.7560, 30, 1500),
    District("vazha-pshavela", "saburtalo", "Важа-Пшавела", "Vazha-Pshavela", "ვაჟა-ფშაველა",
             41.7230, 44.7410, 31, 1000, aliases=("Районы Важа-Пшавела", "Кварталы Важа-Пшавела")),
    District("chughureti", None, "Чугурети", "Chughureti", "ჩუღურეთი", 41.7120, 44.8020, 40, 1500),
    District("krtsanisi", None, "Крцаниси", "Krtsanisi", "კრწანისი", 41.6760, 44.8200, 50, 1500),
    District("isani", None, "Исани", "Isani", "ისანი", 41.6900, 44.8350, 60, 1500),
    District("samgori", None, "Самгори", "Samgori", "სამგორი", 41.6970, 44.8700, 70, 1500),
    District("didube", None, "Дидубе", "Didube", "დიდუბე", 41.7500, 44.7800, 80, 1500),
    District("nadzaladevi", None, "Надзаладеви", "Nadzaladevi", "ნაძალადევი", 41.7480, 44.7950, 90, 1500),
    District("sanzona", "nadzaladevi", "Санзона", "Sanzona", "სანზონა", 41.7700, 44.7780, 91, 1000),
    District("gldani", None, "Глдани", "Gldani", "გლდანი", 41.7920, 44.8180, 100, 1500),
)

BY_SLUG: dict[str, District] = {d.slug: d for d in DISTRICTS}


class UnknownDistrict(ValueError):
    pass


def alias_key(text: str) -> str:
    """``#РайоныВажаПшавела`` / ``Районы Важа-Пшавела`` → ``районыважапшавела`` (letters only, lower, ё→е)."""
    return re.sub(r"[^\w]|_|\d", "", text.lower().replace("ё", "е"))


def _alias_index() -> dict[str, str]:
    out: dict[str, str] = {}
    for d in DISTRICTS:
        for name in (d.slug, d.ru, d.en, d.ka, *d.aliases):
            key = alias_key(name)
            if key in out and out[key] != d.slug:
                raise RuntimeError(f"district alias {name!r} is ambiguous")
            out[key] = d.slug
    return out


ALIASES: dict[str, str] = _alias_index()


def resolve_district(*candidates: str | None) -> District:
    """First candidate (hashtag, then the name after the address) that maps to a known district."""
    tried = [c for c in candidates if c]
    for c in tried:
        slug = ALIASES.get(alias_key(c))
        if slug:
            return BY_SLUG[slug]
    raise UnknownDistrict(
        f"район не распознан: {tried!r} — добавьте его в tools/tbimport/districts.py и новой миграцией в districts"
    )


def district_rows() -> list[dict[str, Any]]:
    return [d.row() for d in sorted(DISTRICTS, key=lambda d: (d.sort_order, d.slug))]

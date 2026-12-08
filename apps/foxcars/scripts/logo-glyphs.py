# /// script
# requires-python = ">=3.12"
# dependencies = ["uharfbuzz==0.53.3", "fonttools==4.61.1", "skia-pathops==0.9.1"]
# ///
"""
Контуры букв логотипа FoxCars (src/logo/glyphs.json) — по аватарке канала @fox_cars: «F», колесо вместо «o»,
«X», ниже «— CARS —». Плюс подпись заставки «CATALOG» / «КАТАЛОГ» (по языку интерфейса — src/i18n/locale.ts).
Колесо рисует код (src/logo/logo.ts), здесь — только буквы.

Зачем контуры, а не шрифт: (1) логотип одинаков в шапке и в заставке (заставка перелетает в шапку и
подменяется ею), (2) заставка видна с первого кадра — до загрузки шрифтов, (3) рисовать букву штрихом можно
только по пути (stroke-dashoffset).

Единицы — «единицы логотипа»: высота прописных F и X = 100, у «CARS» — CARS_CAP; y вниз, базовая линия = 0,
левый край закраски буквы — x = 0. Раскладку (где колесо, где «CARS») считает src/logo/logo.ts.

Шрифты:
  F, X       — Syncopate Bold (Apache License 2.0, © Astigmatic One Eye Typographic Institute) — широкий
               рубленый, как на аватарке;
  CARS,
  подпись    — Montserrat (SIL OFL 1.1, © The Montserrat Project Authors), вариативный; есть кириллица.
Оба — из github.com/google/fonts. Запуск (из apps/foxcars):
    uv run scripts/logo-glyphs.py <Syncopate-Bold.ttf> <Montserrat[wght].ttf>
"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.basePen import decomposeQuadraticSegment
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import OverlapMode, instantiateVariableFont

OUT = Path(__file__).resolve().parent.parent / "src" / "logo" / "glyphs.json"
FOX_CAP = 100.0
CARS_CAP = 32.0
CARS_WGHT, CARS_TRACK = 700, 0.36  # разрядка «CARS» — как на аватарке
SUB_CAP = 30.0
SUB_WGHT, SUB_TRACK = 600, 0.42
# подпись заставки на каждом языке интерфейса
SUB_TEXT = {"ru": "КАТАЛОГ", "en": "CATALOG"}


def num(v: float) -> str:
    r = round(v, 1)
    return str(int(r)) if r == int(r) else str(r)


class ContourPen:
    """Собирает контуры глифа как отдельные SVG-пути: масштаб, y вниз, сдвиг по x."""

    def __init__(self, scale: float, dx: float) -> None:
        self.k = scale
        self.dx = dx
        self.contours: list[str] = []
        self.cur: list[str] = []
        self.xs: list[float] = []
        self.ys: list[float] = []

    def _p(self, pt: tuple[float, float]) -> str:
        x, y = (pt[0] + self.dx) * self.k, -pt[1] * self.k
        self.xs.append(x)
        self.ys.append(y)
        return f"{num(x)} {num(y)}"

    def moveTo(self, pt):  # noqa: N802 — интерфейс пера fontTools/HarfBuzz
        self.cur = [f"M{self._p(pt)}"]

    def lineTo(self, pt):  # noqa: N802
        self.cur.append(f"L{self._p(pt)}")

    def qCurveTo(self, *pts):  # noqa: N802
        for c, p in decomposeQuadraticSegment(pts):
            self.cur.append(f"Q{self._p(c)} {self._p(p)}")

    def curveTo(self, *pts):  # noqa: N802
        if len(pts) != 3:
            raise ValueError("ожидались кубические сегменты из 3 точек")
        self.cur.append("C" + " ".join(self._p(p) for p in pts))

    def closePath(self):  # noqa: N802
        if self.cur:
            self.contours.append("".join(self.cur) + "Z")
        self.cur = []

    endPath = closePath  # noqa: N815


def font_blob(path: str, wght: int | None) -> tuple[bytes, int]:
    """Байты шрифта (вариативный → статический нужной насыщенности со склеенными контурами: иначе буквы
    собраны из перекрывающихся кусков и штрих рисовал бы линии внутри буквы) и высота прописных."""
    tt = TTFont(path)
    if wght is not None and "fvar" in tt:
        tt = instantiateVariableFont(tt, {"wght": wght}, overlap=OverlapMode.REMOVE)
    buf = io.BytesIO()
    tt.save(buf)
    return buf.getvalue(), int(tt["OS/2"].sCapHeight)


def shape(path: str, text: str, cap: float, *, wght: int | None = None, tracking_em: float = 0.0):
    """→ ([(char, contours, xs, ys)], ширина закраски) — буквы в единицах логотипа, левый край закраски первой
    буквы x = 0. Трекинг — между буквами (не после последней)."""
    data, cap_font = font_blob(path, wght)
    face = hb.Face(hb.Blob(data))
    font = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": False})
    k = cap / cap_font
    track = tracking_em * face.upem

    def draw(shift: float) -> list[tuple[str, ContourPen]]:
        x = shift
        pens = []
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions, strict=True):
            pen = ContourPen(k, x + pos.x_offset)
            font.draw_glyph_with_pen(info.codepoint, pen)
            pens.append((text[info.cluster], pen))
            x += pos.x_advance + track
        return pens

    # левый край закраски — 0: рисуем второй раз со сдвигом (в единицах шрифта)
    x0 = min(v for _, p in draw(0.0) for v in p.xs) / k
    pens = draw(-x0)
    glyphs = [(ch, p.contours, p.xs, p.ys) for ch, p in pens]
    width = max(v for _, _, xs, _ in glyphs for v in xs)
    return glyphs, width


def box(glyphs) -> list[float]:
    xs = [v for _, _, gx, _ in glyphs for v in gx]
    ys = [v for _, _, _, gy in glyphs for v in gy]
    return [round(v, 1) + 0.0 for v in (min(xs), min(ys), max(xs), max(ys))]  # + 0.0: без «-0.0»


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    syncopate, montserrat = sys.argv[1], sys.argv[2]

    letters = {}
    for ch in "FX":
        g, width = shape(syncopate, ch, FOX_CAP)
        (_, contours, _, _), = g
        letters[ch] = {"width": round(width, 1), "box": box(g), "contours": contours}

    cars, cars_w = shape(montserrat, "CARS", CARS_CAP, wght=CARS_WGHT, tracking_em=CARS_TRACK)
    subs = {}
    for lang, text in SUB_TEXT.items():
        g, w = shape(montserrat, text, SUB_CAP, wght=SUB_WGHT, tracking_em=SUB_TRACK)
        subs[lang] = {"text": text, "width": round(w, 1), "box": box(g), "d": "".join(c for _, cs, _, _ in g for c in cs)}

    data = {
        "source": (
            "F, X: Syncopate Bold (Apache License 2.0, © Astigmatic); CARS и подпись: Montserrat (SIL OFL 1.1,"
            " © The Montserrat Project Authors); scripts/logo-glyphs.py"
        ),
        "fox": {"cap": FOX_CAP, "F": letters["F"], "X": letters["X"]},
        "cars": {
            "cap": CARS_CAP,
            "wght": CARS_WGHT,
            "trackingEm": CARS_TRACK,
            "width": round(cars_w, 1),
            "box": box(cars),
            # по буквам: заставка прорисовывает их по очереди
            "glyphs": [{"char": ch, "contours": cs} for ch, cs, _, _ in cars],
        },
        # подпись заставки по языкам (ключи — AppLang из src/i18n/locale.ts)
        "sub": {"cap": SUB_CAP, "wght": SUB_WGHT, "trackingEm": SUB_TRACK, **subs},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"ok: {OUT.name} {OUT.stat().st_size} B")
    for ch, v in letters.items():
        print(f"  {ch}: width={v['width']} box={v['box']} contours={len(v['contours'])}")
    print(f"  CARS: width={data['cars']['width']} box={data['cars']['box']}")
    for lang, s in subs.items():
        print(f"  sub {lang} {s['text']}: width={s['width']} box={s['box']}")


if __name__ == "__main__":
    main()

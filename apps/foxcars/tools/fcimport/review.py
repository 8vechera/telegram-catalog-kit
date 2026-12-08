"""``review`` step: ``_import/review.html`` — a stratified random sample of lots to check by hand.

The page is opened by double click (``file://``); images are relative to ``_import/``. Per lot:
left — the post text (escaped, values that went into fields highlighted), the t.me link, the
cover and 3 thumbnails; right — the parsed fields with a ✓/✗ toggle each, flags in red and a
comment box. «Скопировать итог» puts ``{post_id: {wrong_fields, comment, checked}}`` on the
clipboard (falls back to a selectable textarea). Marks are kept in ``localStorage`` (per browser).
"""

from __future__ import annotations

import collections
import html
import json
import random
import re
from datetime import UTC, datetime
from typing import Any

from .parse import DRIVE, FUEL, KEYS, RUN_DRIVE, TRANSMISSION, _DOC_RE, _norm
from .paths import ImportLayout, write_text_atomic

FIELDS = (
    "title", "year", "make", "model", "trim", "price_usd", "mileage_mi", "mileage_actual",
    "engine_l", "turbo", "power_hp", "fuel", "transmission", "drive", "run_drive",
    "run_drive_text", "keys", "airbags_deployed", "damage", "title_type", "title_state",
    "title_note", "seller", "state", "state_code", "auction_date", "vin_masked",
)
THUMBS = 3

# --------------------------------------------------------------------------- sampling


def pick_sample(cars: list[dict[str, Any]], n: int, seed: int) -> list[dict[str, Any]]:
    """Deterministic stratified sample: some flagged lots (rarest flags first), then makes
    round-robin (makes not yet present first), random lot within a make."""
    rnd = random.Random(seed)
    chosen: list[dict[str, Any]] = []
    taken: set[str] = set()

    def take(car: dict[str, Any]) -> None:
        chosen.append(car)
        taken.add(car["id"])

    flagged = [c for c in cars if c["flags"]]
    want_flagged = min(len(flagged), max(3, n // 4), n)
    counts = collections.Counter(f for c in flagged for f in c["flags"])
    for flag in sorted(counts, key=lambda f: (counts[f], f)):
        if len(chosen) >= want_flagged:
            break
        pool = [c for c in flagged if flag in c["flags"] and c["id"] not in taken]
        if pool:
            take(rnd.choice(pool))
    rest = [c for c in flagged if c["id"] not in taken]
    rnd.shuffle(rest)
    while len(chosen) < want_flagged and rest:
        present = {c["make"] for c in chosen}
        fresh = next((c for c in rest if c["make"] not in present), rest[0])
        rest.remove(fresh)
        take(fresh)

    by_make: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
    for car in cars:
        if car["id"] not in taken:
            by_make[str(car["make"])].append(car)
    makes = sorted(by_make)
    rnd.shuffle(makes)
    present = {str(c["make"]) for c in chosen}
    order = [m for m in makes if m not in present] + [m for m in makes if m in present]
    while len(chosen) < n and any(by_make.values()):
        for make in order:
            if len(chosen) >= n:
                break
            pool = by_make[make]
            if pool:
                take(pool.pop(rnd.randrange(len(pool))))
    return sorted(chosen, key=lambda c: c["source"]["post_id"])


# --------------------------------------------------------------------------- highlighting

Span = tuple[int, int, tuple[str, ...]]
_PRICE_SPAN = re.compile(r"\$\s*\d[\d    ]*\d|\$\s*\d")
_MILE_NUM = re.compile(r"\d[\d    ]*\d|\d")
_PAREN = re.compile(r"\(([^)]*)\)")


def _pieces(text: str, start: int, sep: str) -> list[tuple[int, int, str]]:
    """Split ``text`` by ``sep``; return stripped pieces with absolute offsets."""
    out = []
    pos = 0
    for raw in text.split(sep):
        lead = len(raw) - len(raw.lstrip())
        piece = raw.strip()
        if piece:
            s = start + pos + lead
            out.append((s, s + len(piece), piece))
        pos += len(raw) + len(sep)
    return out


def _strip_end_dot(s: int, e: int, text: str) -> int:
    return e - 1 if e > s and text[e - 1] == "." else e


def field_spans(text: str, car: dict[str, Any]) -> list[Span]:
    """Where the values that went into ``car`` fields sit in the post ``text``."""
    text = text.replace("\r\n", "\n")
    spans: list[Span] = []

    def add(s: int, e: int, *names: str) -> None:
        names = tuple(n for n in names if car.get(n) not in (None, []))
        if names and e > s:
            spans.append((s, e, names))

    offset = 0
    for i, raw in enumerate(text.split("\n")):
        lead = len(raw) - len(raw.lstrip())
        line = raw.strip()
        ls = offset + lead
        offset += len(raw) + 1
        if not line:
            continue
        if i == 0:
            if car.get("year") and line[:4] == str(car["year"]):
                add(ls, ls + 4, "year")
                rest_at = ls + 4 + (len(line[4:]) - len(line[4:].lstrip()))
                make = car.get("make") or ""
                src = text[rest_at : rest_at + len(make)]
                if make and src.replace(" ", "-").upper() in {make, make.replace(" ", "-")}:
                    add(rest_at, rest_at + len(make), "make")
                    model = car.get("model") or ""
                    m_at = rest_at + len(make) + 1
                    if model and text[m_at : m_at + len(model)].upper() == model:
                        add(m_at, m_at + len(model), "model")
            continue
        key, sep, value = line.partition(": ")
        vs = ls + len(key) + len(sep)
        ve = _strip_end_dot(vs, ls + len(line), text)
        if sep:
            if key == "Цена аукциона (Buy Now)":
                if m := _PRICE_SPAN.search(value):
                    add(vs + m.start(), vs + m.end(), "price_usd")
            elif key == "Пробег":
                if m := _MILE_NUM.match(value):
                    add(vs, vs + m.end(), "mileage_mi")
                if m := _PAREN.search(value):
                    add(vs + m.start(1), vs + m.end(1), "mileage_actual")
            elif key == "Комплектация":
                add(vs, ve, "trim")
            elif key == "Run & Drive":
                for s, e, piece in _pieces(text[vs:ve], vs, "."):
                    norm = _norm(piece)
                    if norm in KEYS:
                        add(s, e, "keys", "run_drive_text")
                    elif norm in RUN_DRIVE:
                        add(s, e, "run_drive", "run_drive_text")
            elif key == "Повреждения":
                for s, e, _ in _pieces(text[vs:ve], vs, ","):
                    add(s, e, "damage")
            elif key == "Документ":
                if m := _DOC_RE.match(value):
                    for group, name in (("type", "title_type"), ("state", "title_state"),
                                        ("note", "title_note")):
                        if m.group(group):
                            g_end = _strip_end_dot(vs + m.start(group), vs + m.end(group), text)
                            add(vs + m.start(group), g_end, name)
            elif key == "Продавец":
                add(vs, ve, "seller")
            elif key == "Штат":
                add(vs, ve, "state", "state_code")
            elif key == "Дата аукциона":
                add(vs, ve, "auction_date")
            elif key == "VIN":
                add(vs, ve, "vin_masked")
            continue
        norm_line = _norm(line)
        if norm_line.startswith(("подушки безопасности", "состояние подушек")):
            add(ls, _strip_end_dot(ls, ls + len(line), text), "airbags_deployed")
        elif "·" in line:
            for s, e, piece in _pieces(text[ls : _strip_end_dot(ls, ls + len(line), text)], ls, "·"):
                norm = _norm(piece)
                if re.fullmatch(r"\d+(?:[.,]\d+)?\s*л(?:\s+турбо)?", piece):
                    t = piece.find("турбо")
                    if t >= 0:
                        add(s, s + t, "engine_l")
                        add(s + t, e, "turbo")
                    else:
                        add(s, e, "engine_l")
                elif re.fullmatch(r"\d+\s*л\.\s*с\.?", piece):
                    add(s, e, "power_hp")
                elif norm in FUEL:
                    add(s, e, "fuel")
                elif norm in TRANSMISSION:
                    add(s, e, "transmission")
                elif norm in DRIVE:
                    add(s, e, "drive")
    spans.sort()
    clean: list[Span] = []
    for span in spans:
        if not clean or span[0] >= clean[-1][1]:
            clean.append(span)
    return clean


def highlight(text: str, spans: list[Span]) -> str:
    text = text.replace("\r\n", "\n")
    out, pos = [], 0
    for s, e, names in spans:
        out.append(html.escape(text[pos:s]))
        out.append(f'<mark data-f="{" ".join(names)}">{html.escape(text[s:e])}</mark>')
        pos = e
    out.append(html.escape(text[pos:]))
    return "".join(out)


# --------------------------------------------------------------------------- page


def _value(v: Any) -> tuple[str, bool]:
    """(html, is_empty)."""
    if v is None:
        return "null", True
    if isinstance(v, list):
        return (html.escape(", ".join(map(str, v))) if v else "[]"), not v
    if isinstance(v, bool):
        return ("true" if v else "false"), False
    return html.escape(str(v)), False


def render_lot(car: dict[str, Any]) -> str:
    pid = car["source"]["post_id"]
    photos = car["media"]["photos"]
    video = car["media"]["video"]
    if photos:
        cover = (f'<a class="cover" href="{photos[0]["src"]}-1080.webp" target="_blank">'
                 f'<img src="{photos[0]["src"]}-1080.webp" alt="Обложка лота {pid}" '
                 f'width="{photos[0]["w"]}" height="{photos[0]["h"]}" loading="lazy"></a>')
        thumbs = "".join(
            f'<a href="{p["src"]}-1080.webp" target="_blank"><img src="{p["src"]}-400.webp" '
            f'alt="Кадр {p["position"] + 1}" loading="lazy"></a>'
            for p in photos[1 : 1 + THUMBS]
        )
    else:
        cover, thumbs = '<p class="nophoto">Нет фото</p>', ""
    media_note = f"Фото: {len(photos)}"
    if video:
        media_note += f" · видео {video['duration_s']:.0f} с" if video.get("duration_s") else " · видео"
    rows = []
    for name in FIELDS:
        shown, empty = _value(car[name])
        rows.append(
            f'<tr data-f="{name}"><th scope="row">{name}</th>'
            f'<td class="{"null" if empty else "val"}">{shown}</td>'
            f'<td class="ok"><button type="button" class="mark" aria-pressed="false" '
            f'aria-label="{name}: верно" title="Отметить как неверное">✓</button></td></tr>'
        )
    flags = car["flags"]
    flag_html = ("".join(f'<span class="chip">{html.escape(f)}</span>' for f in flags)
                 if flags else '<span class="null">нет</span>')
    text_html = highlight(car["raw_text"], field_spans(car["raw_text"], car))
    return f"""
<article class="lot" id="lot-{pid}" data-id="{pid}">
  <header class="lot-head">
    <h2><span class="pid">#{pid}</span> {html.escape(car["title"] or "")}</h2>
    <div class="lot-actions">
      <a href="{html.escape(car["source"]["url"])}" target="_blank" rel="noopener">Пост в Telegram ↗</a>
      <label class="check"><input type="checkbox" class="js-checked"> Проверено</label>
    </div>
  </header>
  <div class="cols">
    <section class="src" aria-label="Исходный пост">
      {cover}
      <div class="thumbs">{thumbs}</div>
      <p class="muted small">{media_note}</p>
      <pre class="post">{text_html}</pre>
    </section>
    <section class="fields" aria-label="Разобранные поля">
      <table>
        <tbody>{"".join(rows)}</tbody>
        <tfoot><tr><th scope="row">flags</th><td colspan="2" class="flags">{flag_html}</td></tr></tfoot>
      </table>
      <label class="comment">Комментарий
        <textarea class="js-comment" rows="2" placeholder="что не так, если есть"></textarea>
      </label>
    </section>
  </div>
</article>"""


CSS = """
:root{color-scheme:light dark;--bg:#f6f6f4;--card:#fff;--fg:#1c1c1e;--muted:#6b6b70;--line:#e3e3e0;
--mark:#fff1a8;--hot:#ffd84d;--bad:#c62828;--bad-bg:#fdecea;--ok:#2e7d32;--accent:#1f5fbf;
--on-accent:#fff;--on-bad:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#121214;--card:#1c1c1f;--fg:#ececf0;--muted:#9a9aa2;
--line:#2e2e33;--mark:#4a3f12;--hot:#7a6516;--bad:#ff8a80;--bad-bg:#3a1d1b;--ok:#81c784;--accent:#7fb0ff;
--on-accent:#0b1a33;--on-bad:#2a0b08}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--accent)}
.wrap{max-width:1200px;margin:0 auto;padding:16px}
.top{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line)}
.top .wrap{padding-top:12px;padding-bottom:12px;display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline}
h1{font-size:18px;margin:0}
.progress{font-weight:600}.progress .n{font-variant-numeric:tabular-nums}
.muted{color:var(--muted)}.small{font-size:13px;margin:6px 0}
.hint{margin:0 0 16px;color:var(--muted);font-size:14px}
.lot{background:var(--card);border:1px solid var(--line);border-radius:12px;margin:0 0 16px;overflow:hidden;
scroll-margin-top:110px}
.lot.done{border-color:var(--ok)}
.lot-head{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;justify-content:space-between;
padding:12px 16px;border-bottom:1px solid var(--line)}
h2{font-size:16px;margin:0}.pid{color:var(--muted);font-weight:500}
.lot-actions{display:flex;gap:16px;align-items:center}
.check{display:inline-flex;gap:6px;align-items:center;cursor:pointer;user-select:none}
.check input{width:18px;height:18px}
.cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0}
.src,.fields{padding:12px 16px;min-width:0}.src{border-right:1px solid var(--line)}
.cover img{display:block;width:100%;height:auto;border-radius:8px;background:var(--line)}
.thumbs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}
.thumbs img{display:block;width:100%;height:auto;border-radius:6px;background:var(--line)}
.nophoto{color:var(--bad);font-weight:600}
pre.post{white-space:pre-wrap;word-break:break-word;margin:8px 0 0;font:13px/1.55 ui-monospace,Consolas,"SF Mono",monospace;
background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px}
mark{background:var(--mark);color:inherit;border-radius:3px;padding:0 1px}
mark.hot{background:var(--hot);outline:1px solid var(--hot)}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;vertical-align:middle;padding:2px 6px;border-bottom:1px solid var(--line)}
th{font-weight:500;color:var(--muted);white-space:nowrap;font-family:ui-monospace,Consolas,monospace;font-size:12px}
td.val,td.null{word-break:break-word}td.null{color:var(--muted);font-style:italic}
td.ok{width:44px;text-align:right}
tr.hot th,tr.hot td{background:color-mix(in srgb,var(--hot) 25%,transparent)}
tr.wrong th,tr.wrong td{background:var(--bad-bg)}tr.wrong td.val,tr.wrong td.null{color:var(--bad)}
.mark{min-width:34px;height:26px;padding:0;border:1px solid var(--line);border-radius:7px;background:transparent;
color:var(--ok);font-size:15px;line-height:1;cursor:pointer}
.mark[aria-pressed="true"]{color:var(--on-bad);background:var(--bad);border-color:var(--bad)}
.flags{color:var(--bad)}
.chip{display:inline-block;margin:2px 4px 2px 0;padding:1px 8px;border-radius:999px;border:1px solid var(--bad);
color:var(--bad);font:12px/1.6 ui-monospace,Consolas,monospace}
.comment{display:block;margin-top:10px;font-size:13px;color:var(--muted)}
.comment textarea{display:block;width:100%;margin-top:4px;font:14px/1.4 inherit;color:var(--fg);background:var(--bg);
border:1px solid var(--line);border-radius:8px;padding:8px;resize:vertical}
.bottom{position:sticky;bottom:0;background:var(--bg);border-top:1px solid var(--line)}
.bottom .wrap{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding-top:10px;padding-bottom:10px}
.btn{font:inherit;font-weight:600;padding:10px 18px;border-radius:10px;border:0;background:var(--accent);color:var(--on-accent);cursor:pointer}
#fallback{width:100%;min-height:140px;font:12px ui-monospace,Consolas,monospace;color:var(--fg);background:var(--card);
border:1px solid var(--line);border-radius:8px;padding:8px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (max-width:860px){.cols{grid-template-columns:1fr}.src{border-right:0;border-bottom:1px solid var(--line)}
.wrap{padding:12px}.lot-head{padding:10px 12px}.src,.fields{padding:10px 12px}}
"""

JS = r"""
(() => {
  const KEY = document.body.dataset.storeKey;
  const lots = [...document.querySelectorAll('.lot')];
  const total = lots.length;
  const $ = (id) => document.getElementById(id);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
  const save = (state) => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

  function collect() {
    const out = {};
    for (const lot of lots) {
      out[lot.dataset.id] = {
        wrong_fields: [...lot.querySelectorAll('tr.wrong')].map((tr) => tr.dataset.f),
        comment: lot.querySelector('.js-comment').value.trim(),
        checked: lot.querySelector('.js-checked').checked,
      };
    }
    return out;
  }
  function refresh() {
    const state = collect();
    const done = Object.values(state).filter((s) => s.checked).length;
    const wrong = Object.values(state).reduce((n, s) => n + s.wrong_fields.length, 0);
    $('done').textContent = done; $('wrong').textContent = wrong;
    lots.forEach((lot) => lot.classList.toggle('done', state[lot.dataset.id].checked));
    save(state);
  }
  function setWrong(tr, wrong) {
    tr.classList.toggle('wrong', wrong);
    const b = tr.querySelector('.mark');
    b.setAttribute('aria-pressed', String(wrong));
    b.textContent = wrong ? '✗' : '✓';
    b.title = wrong ? 'Вернуть «верно»' : 'Отметить как неверное';
    b.setAttribute('aria-label', tr.dataset.f + (wrong ? ': неверно' : ': верно'));
  }

  const saved = load();
  for (const lot of lots) {
    const s = saved[lot.dataset.id];
    if (s) {
      lot.querySelector('.js-checked').checked = !!s.checked;
      lot.querySelector('.js-comment').value = s.comment || '';
      for (const f of s.wrong_fields || []) {
        const tr = lot.querySelector(`tr[data-f="${f}"]`);
        if (tr) setWrong(tr, true);
      }
    }
    for (const tr of lot.querySelectorAll('tbody tr')) {
      const marks = lot.querySelectorAll(`mark[data-f~="${tr.dataset.f}"]`);
      const hot = (on) => { tr.classList.toggle('hot', on); marks.forEach((m) => m.classList.toggle('hot', on)); };
      tr.addEventListener('mouseenter', () => hot(true));
      tr.addEventListener('mouseleave', () => hot(false));
      tr.addEventListener('focusin', () => hot(true));
      tr.addEventListener('focusout', () => hot(false));
      tr.querySelector('.mark').addEventListener('click', () => { setWrong(tr, !tr.classList.contains('wrong')); refresh(); });
    }
    lot.querySelector('.js-checked').addEventListener('change', refresh);
    lot.querySelector('.js-comment').addEventListener('input', refresh);
  }
  $('total').textContent = total;
  refresh();

  $('copy').addEventListener('click', async () => {
    const json = JSON.stringify(collect(), null, 2);
    const status = $('copy-status');
    try {
      await navigator.clipboard.writeText(json);
      status.textContent = 'Скопировано в буфер.';
      $('fallback').hidden = true;
    } catch {
      const ta = $('fallback');
      ta.hidden = false; ta.value = json; ta.focus(); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      status.textContent = ok ? 'Скопировано (запасной способ).' : 'Буфер недоступен: текст выделен ниже — нажмите Ctrl+C.';
    }
  });
})();
"""


def render(cars: list[dict[str, Any]], *, total: int, seed: int, generated: str) -> str:
    ids = ",".join(str(c["source"]["post_id"]) for c in cars)
    store_key = f"foxcars-review:{seed}:{ids}"
    lots = "".join(render_lot(c) for c in cars)
    return f"""<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<link rel="icon" href="data:,">
<title>Сверка FoxCars</title>
<style>{CSS}</style>
</head>
<body data-store-key="{html.escape(store_key)}">
<header class="top"><div class="wrap">
  <h1>Сверка импорта FoxCars</h1>
  <span class="progress">Проверено <span class="n" id="done">0</span> / <span class="n" id="total">{len(cars)}</span>
   · полей с ✗: <span class="n" id="wrong">0</span></span>
  <span class="muted small">{len(cars)} из {total} лотов · seed {seed} · {html.escape(generated)}</span>
</div></header>
<main class="wrap">
  <p class="hint">Сравните таблицу справа с текстом поста слева (подсвечено то, что попало в поля; наведите
  на строку таблицы — подсветится её источник). Неверное поле — нажмите ✓, станет ✗. Отметьте «Проверено»
  у каждого лота, в конце нажмите «Скопировать итог». Отметки сохраняются в этом браузере.</p>
  {lots}
</main>
<footer class="bottom"><div class="wrap">
  <button type="button" class="btn" id="copy">Скопировать итог</button>
  <span id="copy-status" class="muted small" role="status"></span>
  <textarea id="fallback" hidden readonly aria-label="Итог в JSON"></textarea>
</div></footer>
<script>{JS}</script>
</body>
</html>
"""


def run_review(layout: ImportLayout, *, sample: int = 20, seed: int = 1) -> list[int]:
    doc = json.loads(layout.cars.read_text(encoding="utf-8"))
    cars = doc["cars"]
    picked = pick_sample(cars, sample, seed)
    generated = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    write_text_atomic(layout.review, render(picked, total=len(cars), seed=seed, generated=generated))
    ids = [c["source"]["post_id"] for c in picked]
    makes = len({c["make"] for c in picked})
    flagged = sum(1 for c in picked if c["flags"])
    print(f"review.html: {len(picked)} лотов, марок {makes}, с флагами {flagged}: {ids}")
    return ids

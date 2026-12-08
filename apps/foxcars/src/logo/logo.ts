/**
 * Логотип FoxCars — по аватарке канала @fox_cars: «F», колесо вместо «o», «X», ниже «— CARS —».
 * Одна разметка на шапку (components/BrandLink → FoxLogo) и заставку (vite/splash.ts): заставка в конце
 * перелетает на логотип в шапке и подменяется им — геометрия обязана совпадать до точки.
 *
 * Буквы — контурами (src/logo/glyphs.json, scripts/logo-glyphs.py), колесо — здесь. Единицы — «единицы
 * логотипа»: высота F и X = 100, y вниз, базовая линия F/X = 0.
 *
 * Цвета — CSS-переменными с запасными значениями «хром на тёмном» (заставка всегда тёмная); шапка в светлой
 * теме переопределяет их в styles/app.css:
 *   --fcl-c1…--fcl-c4  градиент букв сверху вниз (резкий перелом посередине — «хром», как на аватарке);
 *   --fcl-cars         «CARS»;   --fcl-line — черты по бокам «CARS» (фирменный оранжево-красный);
 *   --fcl-tire, --fcl-tread, --fcl-metal, --fcl-rim — колесо (одинаковое в обеих темах: тёмная шина).
 *
 * Модуль без зависимостей (только типы): его читают и браузер, и Node (плагин Vite).
 */
import type { AppLang } from '../i18n/locale.ts';

type Box = [number, number, number, number];

export interface LogoGlyphs {
  source: string;
  fox: {
    cap: number;
    F: { width: number; box: number[]; contours: string[] };
    X: { width: number; box: number[]; contours: string[] };
  };
  cars: { cap: number; width: number; box: number[]; glyphs: { char: string; contours: string[] }[] };
  /** Подпись заставки на каждом языке интерфейса: «CATALOG» / «КАТАЛОГ». */
  sub: { cap: number; wght: number; trackingEm: number } & Record<AppLang, SubGlyphs>;
}

export interface SubGlyphs {
  text: string;
  width: number;
  box: Box;
  d: string;
}

/** Зазор между буквой и шиной. */
const GAP = 7;
/** Радиус колеса: на аватарке колесо крупнее букв (≈ 1,24 высоты). */
const R = 62;
/** От низа колеса до верха «CARS». */
const CARS_GAP = 16;
/** От «CARS» до черт по бокам. */
const LINE_GAP = 13;
const LINE_H = 4.5;
const PAD = 2;

export interface LogoLayout {
  /** x0, y0, ширина, высота (единицы логотипа). */
  viewBox: Box;
  wheel: { cx: number; cy: number; r: number };
  xLeft: number;
  cars: { x: number; baseline: number };
  lines: { y: number; h: number; left: [number, number]; right: [number, number] };
}

/** Что нужно логотипу (подпись заставки — нет: её рисует только vite/splash.ts). */
export type LogoParts = Pick<LogoGlyphs, 'fox' | 'cars'>;

export function logoLayout(g: LogoParts): LogoLayout {
  const cap = g.fox.cap;
  const cx = g.fox.F.width + GAP + R;
  const cy = -cap / 2;
  const xLeft = cx + R + GAP;
  const width = xLeft + g.fox.X.width;
  const carsTop = cy + R + CARS_GAP;
  const baseline = carsTop + g.cars.cap;
  const carsX = (width - g.cars.width) / 2;
  const lineY = baseline - g.cars.cap / 2 - LINE_H / 2;
  const top = cy - R - PAD;
  const bottom = baseline + PAD;
  return {
    viewBox: [-PAD, round(top), round(width + 2 * PAD), round(bottom - top)],
    wheel: { cx: round(cx), cy, r: R },
    xLeft: round(xLeft),
    cars: { x: round(carsX), baseline: round(baseline) },
    lines: {
      y: round(lineY),
      h: LINE_H,
      left: [0, round(carsX - LINE_GAP)],
      right: [round(carsX + g.cars.width + LINE_GAP), round(width)],
    },
  };
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}

export function logoViewBox(g: LogoParts): string {
  return logoLayout(g).viewBox.join(' ');
}

/** Ширина / высота логотипа (для aspect-ratio). */
export function logoAspect(g: LogoParts): number {
  const [, , w, h] = logoLayout(g).viewBox;
  return w / h;
}

/** Одна спица (смотрит вверх): сужается к ступице, у обода раздвоена — как на аватарке. */
const SPOKE = 'M-4.2 -10L4.2 -10L10.6 -40.6L-10.6 -40.6ZM0 -19.5L4.6 -40.6L-4.6 -40.6Z';

/** Колесо с центром в (0, 0). */
function wheelMarkup(): string {
  const spokes = [0, 72, 144, 216, 288]
    .map((a) => `<path transform="rotate(${String(a)})" d="${SPOKE}"/>`)
    .join('');
  return [
    `<circle r="${String(R)}" style="fill:var(--fcl-tire,#101216)"/>`,
    // протектор: 48 насечек по кругу
    `<circle r="55.5" fill="none" stroke-width="9" pathLength="96" stroke-dasharray="1 1" style="stroke:var(--fcl-tread,#3b414a)"/>`,
    `<circle r="61" fill="none" stroke-width="1.6" style="stroke:var(--fcl-metal,#e4e7eb);opacity:.5"/>`,
    `<circle r="43" stroke-width="3.4" style="fill:var(--fcl-rim,#07080a);stroke:var(--fcl-metal,#e4e7eb)"/>`,
    `<g fill-rule="evenodd" style="fill:var(--fcl-metal,#e4e7eb)">${spokes}</g>`,
    `<circle r="11.5" style="fill:var(--fcl-metal,#e4e7eb)"/>`,
    `<circle r="7" style="fill:var(--fcl-rim,#07080a)"/>`,
    `<circle r="3" style="fill:var(--fcl-metal,#e4e7eb)"/>`,
  ].join('');
}

export interface LogoMarkupOptions {
  /** Префикс id градиента: на странице может быть два логотипа сразу (заставка + шапка). */
  id: string;
  /** Заставка: ещё контуры F, X, CARS для прорисовки штрихом (классы — src/splash/splash.css). */
  splash?: boolean;
}

/**
 * Содержимое `<svg viewBox={logoViewBox(g)}>`. Группы (классы — для анимаций заставки и шапки):
 * `fcl-fox` (F и X), `fcl-roll` (колесо: сдвигать — заставка вкатывает его), внутри `fcl-spin` (вращать вокруг
 * центра колеса — `transform-box: fill-box; transform-origin: center`), `fcl-lines` / `fcl-line` (черты),
 * `fcl-cars` (буквы CARS); в заставке ещё `fcl-outline` (контуры F и X для прорисовки штрихом).
 * Классы для CSS-transform — только на элементах без атрибута transform (CSS его заменил бы).
 */
export function logoMarkup(g: LogoParts, { id, splash = false }: LogoMarkupOptions): string {
  const L = logoLayout(g);
  const grad = `${id}-chrome`;
  const fPath = g.fox.F.contours.join('');
  const xPath = g.fox.X.contours.join('');
  const carsPath = g.cars.glyphs.flatMap((gl) => gl.contours).join('');
  const xMove = `translate(${String(L.xLeft)} 0)`;
  const carsMove = `translate(${String(L.cars.x)} ${String(L.cars.baseline)})`;
  const { y, h, left, right } = L.lines;

  const parts = [
    // градиент «хром»: по высоте букв (единицы страницы, общий для F и X)
    `<defs><linearGradient id="${grad}" gradientUnits="userSpaceOnUse" x1="0" y1="${String(-g.fox.cap)}" x2="0" y2="0">`,
    '<stop offset="0" style="stop-color:var(--fcl-c1,#fff)"/>',
    '<stop offset=".47" style="stop-color:var(--fcl-c2,#e3e6ea)"/>',
    '<stop offset=".47" style="stop-color:var(--fcl-c3,#8e96a1)"/>',
    '<stop offset="1" style="stop-color:var(--fcl-c4,#c9ced5)"/>',
    '</linearGradient></defs>',
    `<g class="fcl-fox" fill="url(#${grad})"><path d="${fPath}"/><path transform="${xMove}" d="${xPath}"/></g>`,
    // CSS-transform заменяет атрибут transform → сдвиг на место — во внутренней группе, анимации — на внешней
    `<g class="fcl-roll"><g transform="translate(${String(L.wheel.cx)} ${String(L.wheel.cy)})"><g class="fcl-spin">${wheelMarkup()}</g></g></g>`,
    `<g class="fcl-lines" style="fill:var(--fcl-line,#ff5a1f)">`,
    `<rect class="fcl-line" x="${String(left[0])}" y="${String(y)}" width="${String(round(left[1] - left[0]))}" height="${String(h)}" rx="${String(h / 2)}"/>`,
    `<rect class="fcl-line" x="${String(right[0])}" y="${String(y)}" width="${String(round(right[1] - right[0]))}" height="${String(h)}" rx="${String(h / 2)}"/>`,
    '</g>',
    `<g class="fcl-cars" style="fill:var(--fcl-cars,#f1f3f6)"><path transform="${carsMove}" d="${carsPath}"/></g>`,
  ];

  if (splash) {
    // контуры для прорисовки штрихом: по одному пути на контур, `--i` — номер буквы (очерёдность)
    const outline = (d: string, i: number, transform?: string) =>
      `<path class="fcs-o" style="--i:${String(i)}" pathLength="1"${transform ? ` transform="${transform}"` : ''} d="${d}"/>`;
    parts.push(
      '<g class="fcl-outline">',
      ...g.fox.F.contours.map((d) => outline(d, 0)),
      ...g.fox.X.contours.map((d) => outline(d, 1, xMove)),
      '</g>',
    );
  }
  return parts.join('');
}

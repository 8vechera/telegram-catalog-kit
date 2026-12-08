/**
 * Перелёт логотипа заставки на логотип в шапке: какой translate + scale (transform-origin 0 0) совмещает
 * их рамки. Оба — одна и та же разметка с одним viewBox (src/logo/logo.ts), пропорции рамок равны —
 * после перелёта логотипы ложатся друг на друга до точки.
 */

/** Рамка на экране (px, getBoundingClientRect). */
export interface Rect {
  left: number;
  top: number;
  width: number;
}

export interface Flight {
  tx: number;
  ty: number;
  scale: number;
}

export function flightTransform(from: Rect, to: Rect): Flight {
  return { tx: to.left - from.left, ty: to.top - from.top, scale: to.width / from.width };
}

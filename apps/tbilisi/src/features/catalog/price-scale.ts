/**
 * Шкала ползунка цены — чистые функции (тест: price-scale.test.ts). Шкала — в валюте показа ($ или ₾), в URL —
 * всегда доллары; крайние положения ползунка = «без ограничения» (параметр не пишется).
 */
import type { RangeValue } from '@catalog-kit/core';
import { gelToUsd, toGel, type Currency } from '../../format';
import type { FxRate } from '../../data/schema';

export interface PriceScale {
  currency: Currency;
  lo: number;
  hi: number;
  step: number;
}

/** Шаг ползунка: $50 / ₾100. */
export const PRICE_STEP: Readonly<Record<Currency, number>> = { USD: 50, GEL: 100 };

function toDisplay(usd: number, currency: Currency, fx: FxRate | null): number {
  return currency === 'GEL' && fx ? (toGel(usd, fx) ?? usd) : usd;
}

/** Границы шкалы по ценам (USD) подходящих квартир и текущему значению фильтра — кратно шагу. */
export function priceScale(pricesUsd: readonly number[], value: RangeValue | null, currency: Currency, fx: FxRate | null): PriceScale {
  const cur: Currency = currency === 'GEL' && fx ? 'GEL' : 'USD';
  const step = PRICE_STEP[cur];
  const all = [...pricesUsd, ...(value?.min !== undefined ? [value.min] : []), ...(value?.max !== undefined ? [value.max] : [])].map(
    (p) => toDisplay(p, cur, fx),
  );
  if (all.length === 0) return { currency: cur, lo: 0, hi: step * 100, step };
  const lo = Math.floor(Math.min(...all) / step) * step;
  let hi = Math.ceil(Math.max(...all) / step) * step;
  if (hi <= lo) hi = lo + step;
  return { currency: cur, lo, hi, step };
}

/** Значение фильтра (USD) → положения ползунков в валюте шкалы (нет границы — край шкалы). */
export function toThumbs(value: RangeValue | null, scale: PriceScale, fx: FxRate | null): [number, number] {
  const conv = (usd: number) => {
    const v = Math.round(toDisplay(usd, scale.currency, fx) / scale.step) * scale.step;
    return Math.min(scale.hi, Math.max(scale.lo, v));
  };
  return [value?.min !== undefined ? conv(value.min) : scale.lo, value?.max !== undefined ? conv(value.max) : scale.hi];
}

/** Положения ползунков → значение фильтра в USD; край шкалы = без ограничения; оба края — фильтра нет. */
export function fromThumbs([a, b]: readonly [number, number], scale: PriceScale, fx: FxRate | null): RangeValue | undefined {
  const usd = (v: number) => (scale.currency === 'GEL' && fx ? gelToUsd(v, fx) : v);
  const out: RangeValue = {};
  if (a > scale.lo) out.min = usd(a);
  if (b < scale.hi) out.max = usd(b);
  return out.min === undefined && out.max === undefined ? undefined : out;
}

/** Гистограмма: сколько цен в каждом из `bins` равных отрезков шкалы. */
export function histogram(pricesUsd: readonly number[], scale: PriceScale, fx: FxRate | null, bins = 24): number[] {
  const counts = new Array<number>(bins).fill(0);
  const width = (scale.hi - scale.lo) / bins;
  for (const p of pricesUsd) {
    const v = toDisplay(p, scale.currency, fx);
    const i = Math.min(bins - 1, Math.max(0, Math.floor((v - scale.lo) / width)));
    counts[i] = (counts[i] ?? 0) + 1;
  }
  return counts;
}

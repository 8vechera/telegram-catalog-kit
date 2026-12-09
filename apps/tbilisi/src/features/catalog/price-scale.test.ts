import { describe, expect, it } from 'vitest';
import { fromThumbs, histogram, priceScale, toThumbs } from './price-scale';

const fx = { rate_date: '2026-12-07', usd_gel: 2.5902 };
const prices = [420, 650, 900, 1200, 2450];

describe('шкала цены', () => {
  it('долларовая шкала кратна $50, края — без ограничения', () => {
    const s = priceScale(prices, null, 'USD', fx);
    expect(s).toEqual({ currency: 'USD', lo: 400, hi: 2450, step: 50 });
    expect(toThumbs(null, s, fx)).toEqual([400, 2450]);
    expect(fromThumbs([400, 2450], s, fx)).toBeUndefined();
    expect(fromThumbs([600, 2450], s, fx)).toEqual({ min: 600 });
    expect(fromThumbs([400, 1000], s, fx)).toEqual({ max: 1000 });
  });

  it('в лари: шкала кратна ₾100, в URL — доллары', () => {
    const s = priceScale(prices, null, 'GEL', fx);
    expect(s.currency).toBe('GEL');
    expect(s.lo).toBe(1000); // 420 × 2.5902 = 1088 → 1000
    expect(s.hi).toBe(6400); // 2450 × 2.5902 = 6346 → 6400
    expect(fromThumbs([2000, 6400], s, fx)).toEqual({ min: 772 }); // 2000 / 2.5902
    expect(toThumbs({ min: 772 }, s, fx)).toEqual([2000, 6400]);
  });

  it('без курса — всегда доллары', () => {
    expect(priceScale(prices, null, 'GEL', null).currency).toBe('USD');
  });

  it('значение фильтра вне цен расширяет шкалу; пусто — запасная шкала', () => {
    expect(priceScale([900], { max: 3000 }, 'USD', fx)).toEqual({ currency: 'USD', lo: 900, hi: 3000, step: 50 });
    expect(priceScale([], null, 'USD', fx)).toEqual({ currency: 'USD', lo: 0, hi: 5000, step: 50 });
    expect(priceScale([500], null, 'USD', fx)).toEqual({ currency: 'USD', lo: 500, hi: 550, step: 50 });
  });

  it('гистограмма раскладывает все цены', () => {
    const s = priceScale(prices, null, 'USD', fx);
    const h = histogram(prices, s, fx, 4);
    expect(h.reduce((a, b) => a + b, 0)).toBe(prices.length);
    expect(h[0]).toBe(3); // 420, 650, 900 в [400, 912)
    expect(h[3]).toBe(1); // 2450 — в последнем
  });
});

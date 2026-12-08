import { describe, expect, it } from 'vitest';
import {
  auctionStatus,
  carHeading,
  formatLiters,
  formatLongDate,
  formatMileage,
  formatPrice,
  formatShortDate,
  milesToKm,
  shortDamage,
} from './format';

// локаль — src/i18n/locale.ts (en-US); в ru-RU Intl разделяет тысячи неразрывным пробелом — нормализуем пробелы
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('format', () => {
  it('price and mileage', () => {
    expect(plain(formatPrice(9900))).toBe('$9,900');
    expect(plain(formatPrice(125000))).toBe('$125,000');
    expect(milesToKm(41200)).toBe(66300);
    expect(plain(formatMileage(41200, { mi: 'mi', km: 'km' }))).toBe('41,200 mi · 66,300 km');
    expect(formatLiters(2)).toBe('2.0');
    expect(formatLiters(3.5)).toBe('3.5');
  });

  it('heading', () => {
    expect(carHeading({ year: 2021, make: 'TOYOTA', model: 'CAMRY' })).toBe('2021 TOYOTA CAMRY');
  });

  it('auction dates', () => {
    expect(auctionStatus('2026-12-03', '2026-12-01')).toBe('upcoming');
    expect(auctionStatus('2026-12-01', '2026-12-01')).toBe('today');
    expect(auctionStatus('2026-11-30', '2026-12-01')).toBe('passed');
    expect(formatShortDate('2026-12-03')).toBe('Dec 3');
    expect(plain(formatLongDate('2026-12-03'))).toBe('December 3, 2026');
  });

  it('short damage', () => {
    expect(shortDamage(['Front end'])).toBe('Front end');
    expect(shortDamage(['a', 'b', 'c', 'd'])).toBe('a, b +2');
    expect(shortDamage([])).toBe('');
  });
});

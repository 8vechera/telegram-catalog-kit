import { describe, expect, it } from 'vitest';
import { dateFormat, intlSupports, numberLocale } from './intl';

// В Node ICU полный (грузинский есть) — сверяем запасной путь с настоящим Intl.
describe('грузинский без ICU браузера', () => {
  it('Node знает ka-GE; в браузере без данных — запасной путь', () => {
    expect(intlSupports('ka-GE')).toBe(true);
    expect(numberLocale('ka-GE')).toBe('ka-GE');
    expect(numberLocale('ka-GE', false)).toBe('pl-PL');
    expect(numberLocale('ru-RU', false)).toBe('ru-RU');
  });

  it('числа «двойника» pl-PL совпадают с ka-GE символ в символ', () => {
    for (const n of [0, 7, 950, 3108, 12450, 12450.5, 1234567.25, 2.5902]) {
      for (const o of [{ maximumFractionDigits: 0 }, { minimumFractionDigits: 0, maximumFractionDigits: 1 }, { minimumFractionDigits: 4, maximumFractionDigits: 4 }]) {
        expect(new Intl.NumberFormat('pl-PL', o).format(n), String(n)).toBe(new Intl.NumberFormat('ka-GE', o).format(n));
      }
    }
  });

  it('свои названия месяцев = Intl ka-GE (длинная и короткая дата, все 12 месяцев)', () => {
    const real = dateFormat('ka-GE', true);
    const fallback = dateFormat('ka-GE', false);
    for (let m = 1; m <= 12; m++) {
      const iso = `2026-${String(m).padStart(2, '0')}-07T10:00:00+00:00`;
      expect(fallback.longDate(iso)).toBe(real.longDate(iso));
      expect(fallback.shortDate(iso)).toBe(real.shortDate(iso));
    }
    expect(fallback.longDate('2026-12-07')).toBe('7 დეკემბერი, 2026');
  });

  it('другие языки — обычный Intl', () => {
    expect(dateFormat('en-US', false).longDate('2026-12-07')).toBe('December 7, 2026');
    expect(dateFormat('ru-RU').shortDate('2026-12-07')).toBe('7 дек');
  });
});

import { describe, expect, it } from 'vitest';
import { daysUntil, formatMoney, localeFormat } from './format';

// Intl разделяет тысячи и отделяет символ валюты неразрывными пробелами — для сравнения нормализуем
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('localeFormat', () => {
  it('числа: en-US / ru-RU / ka-GE', () => {
    expect(localeFormat('en-US').number(1234567)).toBe('1,234,567');
    expect(plain(localeFormat('ru-RU').number(1234567))).toBe('1 234 567');
    expect(plain(localeFormat('ka-GE').number(1234567))).toBe('1 234 567');
    expect(localeFormat('en-US').number(9900.6)).toBe('9,901');
    expect(localeFormat('en-US').decimal(2, 1, 2)).toBe('2.0');
    expect(localeFormat('ru-RU').decimal(3.25, 1, 2)).toBe('3,25');
  });

  it('даты: короткая без точки сокращения, длинная', () => {
    expect(localeFormat('en-US').shortDate('2026-12-03')).toBe('Dec 3');
    expect(localeFormat('ru-RU').shortDate('2026-12-03')).toBe('3 дек');
    expect(localeFormat('ka-GE').shortDate('2026-12-03T10:00:00Z')).toBe('3 დეკ');
    expect(plain(localeFormat('en-US').longDate('2026-12-03'))).toBe('December 3, 2026');
    expect(plain(localeFormat('ru-RU').longDate('2026-12-03'))).toBe('3 декабря 2026 г.');
  });

  it('один объект на локаль', () => {
    expect(localeFormat('ka-GE')).toBe(localeFormat('ka-GE'));
  });
});

describe('formatMoney', () => {
  it('USD и GEL: символ по месту локали, лари — всегда «₾» (Intl в ru-RU пишет «ლ»)', () => {
    expect(formatMoney(85000, 'USD', 'en-US')).toBe('$85,000');
    expect(formatMoney(230000, 'GEL', 'en-US')).toBe('₾230,000');
    expect(plain(formatMoney(85000, 'USD', 'ru-RU'))).toBe('85 000 $');
    expect(plain(formatMoney(230000, 'GEL', 'ru-RU'))).toBe('230 000 ₾');
    expect(plain(formatMoney(85000, 'USD', 'ka-GE'))).toBe('85 000 $');
    expect(plain(formatMoney(230000, 'GEL', 'ka-GE'))).toBe('230 000 ₾');
  });

  it('без копеек; незнакомая валюта — символ Intl', () => {
    expect(formatMoney(999.5, 'USD', 'en-US')).toBe('$1,000');
    expect(formatMoney(10, 'EUR', 'en-US')).toBe('€10');
  });
});

describe('daysUntil', () => {
  it('завтра → 1, вчера → -1, через месяц', () => {
    expect(daysUntil('2026-12-02', '2026-12-01')).toBe(1);
    expect(daysUntil('2026-11-30', '2026-12-01')).toBe(-1);
    expect(daysUntil('2027-01-01', '2026-12-01')).toBe(31);
  });
});

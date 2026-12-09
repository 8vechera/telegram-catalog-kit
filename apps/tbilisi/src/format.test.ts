import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import i18n from './i18n';
import { formatAmount, formatArea, formatRadius, formatRate, gelToUsd, specsLine, toGel } from './format';

const fx = { rate_date: '2026-12-07', usd_gel: 2.5902 };

describe('деньги', () => {
  it('знак перед числом, разряды по языку', () => {
    expect(formatAmount(1200, 'USD', 'en-US')).toBe('$1,200');
    expect(formatAmount(1200, 'USD', 'ru-RU')).toBe('$1 200');
    // грузинский (CLDR): 4 цифры без разделителя, с 5 — пробел
    expect(formatAmount(3108, 'GEL', 'ka-GE')).toBe('₾3108');
    expect(formatAmount(12450, 'GEL', 'ka-GE')).toMatch(/^₾12\s450$/u);
    expect(formatAmount(450, 'GEL', 'en-US')).toBe('₾450');
  });

  it('лари = round(usd × курс); курса нет — null', () => {
    expect(toGel(1200, fx)).toBe(3108); // 3108.24
    expect(toGel(420, fx)).toBe(1088); // 1087.884
    expect(toGel(1200, null)).toBeNull();
    expect(gelToUsd(3108, fx)).toBe(1200);
  });

  it('курс — 4 знака', () => {
    expect(formatRate(2.5902, 'en-US')).toBe('2.5902');
    expect(formatRate(2.59, 'ru-RU')).toBe('2,5900');
  });
});

describe('площадь, радиус, характеристики', () => {
  it('площадь с одним знаком, только если он есть', () => {
    expect(formatArea(65, 'en-US')).toBe('65');
    expect(formatArea(61.5, 'ru-RU')).toBe('61,5');
  });

  it('радиус: метры до километра, дальше км', () => {
    const units = { m: 'm', km: 'km' };
    expect(formatRadius(800, 'en-US', units)).toBe('800 m');
    expect(formatRadius(1000, 'en-US', units)).toBe('1 km');
    expect(formatRadius(1500, 'ru-RU', { m: 'м', km: 'км' })).toBe('1,5 км');
  });

  it('строка характеристик на трёх языках', async () => {
    const l = { bedrooms: 2, area_m2: 65, floor: 2, floors_total: 3 };
    const t = (lng: string): TFunction => i18n.getFixedT(lng);
    await i18n.loadLanguages(['en', 'ru', 'ka']);
    expect(specsLine(t('en'), l, 'en-US')).toBe('2 bedrooms · 65 m² · fl. 2/3');
    expect(specsLine(t('ru'), l, 'ru-RU')).toBe('2 спальни · 65 м² · 2/3 эт.');
    expect(specsLine(t('ka'), l, 'ka-GE')).toBe('2 საძინებელი · 65 მ² · 2/3 სართ.');
    expect(specsLine(t('ru'), { bedrooms: 0, area_m2: null, floor: 5, floors_total: null }, 'ru-RU')).toBe('Студия · 5 эт.');
    expect(specsLine(t('ru'), { bedrooms: 5, area_m2: 150.5, floor: null, floors_total: 9 }, 'ru-RU')).toBe(
      '5 спален · 150,5 м²',
    );
  });
});

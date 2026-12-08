import { describe, expect, it } from 'vitest';
import { createFixtureCars } from '../../data/fixtures';
import i18n from '../../i18n';
import { daysUntil, formatPrice } from '../../format';
import { buildLeadMessage, carPageUrl, lotUrl, managerUsername, shareText } from './lead';

const car = createFixtureCars(new Date('2026-12-01T12:00:00Z'))[0];
if (!car) throw new Error('no fixtures');
const t = i18n.t.bind(i18n);

describe('lead message', () => {
  it('has the car, partial VIN, price and lot link — line by line', () => {
    const pageUrl = 'https://demo.example/foxcars/#/car/fc-1001';
    const text = buildLeadMessage({ ...car, price_usd: 9900, vin_masked: '4T1G11AK0MU******' }, pageUrl, t);
    const lines = text.split('\n');
    expect(lines[0]).toBe("Hello! I'm interested in this car:");
    expect(lines[1]).toBe([car.year, car.make, car.model, car.trim].filter(Boolean).join(' '));
    expect(lines).toContain('VIN: 4T1G11AK0MU******');
    expect(lines).toContain('Buy Now price: $9,900');
    // у фикстур источник не t.me — ссылка на страницу каталога
    expect(lines.at(-1)).toBe(`Lot: ${pageUrl}`);
  });

  it('skips missing VIN, says «on request» without price, links the Telegram post when there is one', () => {
    const tgCar = {
      ...car,
      price_usd: null,
      vin_masked: null,
      source: { ...car.source, url: 'https://t.me/SomeChannel/123' },
    };
    const text = buildLeadMessage(tgCar, 'https://x.y/#/car/fc-1', t);
    expect(text).not.toContain('VIN');
    expect(text).toContain('Price: on request');
    expect(text.endsWith('Lot: https://t.me/SomeChannel/123')).toBe(true);
    expect(lotUrl(tgCar, 'https://x.y/')).toBe('https://t.me/SomeChannel/123');
  });

  it('share text: heading + price', () => {
    expect(shareText({ year: 2021, make: 'TOYOTA', model: 'CAMRY', price_usd: 9900 })).toBe(
      `2021 TOYOTA CAMRY — ${formatPrice(9900)}`,
    );
    expect(shareText({ year: 2021, make: 'TOYOTA', model: 'CAMRY', price_usd: null })).toBe('2021 TOYOTA CAMRY');
  });
});

describe('links', () => {
  it('carPageUrl drops Telegram launch query and sets the hash route', () => {
    expect(carPageUrl('https://demo.example/foxcars/?tgWebAppStartParam=car_1#/', 'fc-1001')).toBe(
      'https://demo.example/foxcars/#/car/fc-1001',
    );
    expect(carPageUrl('http://localhost:5173/#/?make=TOYOTA', 'fc-7')).toBe('http://localhost:5173/#/car/fc-7');
  });

  it('managerUsername: only a valid Telegram username, otherwise hidden (null)', () => {
    expect(managerUsername('@demo_manager')).toBe('demo_manager');
    expect(managerUsername('')).toBeNull();
    expect(managerUsername('not a name')).toBeNull();
  });
});

describe('daysUntil', () => {
  it('counts calendar days', () => {
    expect(daysUntil('2026-12-01', '2026-12-01')).toBe(0);
    expect(daysUntil('2026-12-02', '2026-12-01')).toBe(1);
    expect(daysUntil('2027-01-01', '2026-12-01')).toBe(31);
    expect(daysUntil('2026-11-28', '2026-12-01')).toBe(-3);
  });
});

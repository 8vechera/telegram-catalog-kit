import { describe, expect, it } from 'vitest';
import { createFixtureCars } from './fixtures';
import { CarSchema, type Car } from './schema';
import { CAR_SELECT, carsPageUrl, rowToCar, supabasePhotoUrl } from './supabase';

/** Машина → строка, как её отдаёт PostgREST (cars + вложенные car_photos). Обратное к rowToCar. */
function toRow(car: Car): Record<string, unknown> {
  const { source, media, ...rest } = car;
  return {
    ...rest,
    source_post_id: source.post_id,
    source_date: source.date,
    source_edit_date: source.edit_date,
    source_url: source.url,
    car_photos: media.photos.map((p) => ({ position: p.position, path: p.src, w: p.w, h: p.h })),
  };
}

const cars = createFixtureCars(new Date('2026-12-01T12:00:00Z'));

describe('Supabase → Car', () => {
  it('строка PostgREST превращается в валидную машину без потерь (кроме видео — его в базе нет)', () => {
    for (const car of cars.slice(0, 10)) {
      const back = CarSchema.parse(rowToCar(toRow(car)));
      expect(back).toEqual({ ...car, media: { ...car.media, video: null } });
    }
  });

  it('select запрашивает ровно поля Car (каждое поле схемы есть в запросе)', () => {
    const selected = new Set(CAR_SELECT.replace(/\(.*?\)/g, '').split(','));
    const fromRow = new Set(Object.keys(toRow(cars[0] as Car)));
    expect([...fromRow].filter((k) => !selected.has(k))).toEqual([]);
  });

  it('адрес первой порции: только опубликованные, свежие сверху, ключ в адресе', () => {
    const url = new URL(carsPageUrl('https://x.supabase.co', 'sb_publishable_TEST'));
    expect(url.pathname).toBe('/rest/v1/cars');
    expect(url.searchParams.get('status')).toBe('eq.published');
    expect(url.searchParams.get('order')).toBe('source_post_id.desc');
    expect(url.searchParams.get('limit')).toBe('1000');
    expect(url.searchParams.get('apikey')).toBe('sb_publishable_TEST');
  });

  it('адрес порции — символ в символ как до выноса в ядро (с ним совпадает <link rel="preload"> в index.html)', () => {
    const legacy = new URLSearchParams({
      select: CAR_SELECT,
      status: 'eq.published',
      order: 'source_post_id.desc',
      limit: '1000',
      offset: '2000',
      apikey: 'sb_publishable_TEST',
    });
    expect(carsPageUrl('https://x.supabase.co', 'sb_publishable_TEST', 2000)).toBe(
      `https://x.supabase.co/rest/v1/cars?${legacy.toString()}`,
    );
  });

  it('фото — из публичного бакета', () => {
    expect(supabasePhotoUrl('https://x.supabase.co', '29167/01', 400)).toBe(
      'https://x.supabase.co/storage/v1/object/public/car-photos/29167/01-400.webp',
    );
  });
});

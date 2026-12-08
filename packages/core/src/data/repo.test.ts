import { describe, expect, it } from 'vitest';
import { defineFilters, defineSorts } from '../catalog/types';
import { createLazyRepo, createMemoryRepo, type CatalogRepository } from './repo';

interface Flat {
  id: string;
  district: string;
  price_usd: number;
}

const flats: Flat[] = [
  { id: 'a', district: 'vake', price_usd: 900 },
  { id: 'b', district: 'saburtalo', price_usd: 600 },
  { id: 'c', district: 'vake', price_usd: 1500 },
];

const filters = defineFilters<Flat>()([
  { id: 'district', kind: 'multi', field: 'district', label: 'filters.district' },
  { id: 'price', kind: 'range', field: 'price_usd', label: 'filters.price' },
]);
const sorts = defineSorts<Flat>()([
  { id: 'cheap', field: 'price_usd', dir: 'asc', label: 'sort.cheap' },
  { id: 'dear', field: 'price_usd', dir: 'desc', label: 'sort.dear' },
]);

const makeRepo = () =>
  createMemoryRepo(flats, {
    filters,
    sorts,
    getId: (f) => f.id,
    source: 'fixtures',
    demo: true,
    photoUrl: (src, size) => `/p/${src}-${String(size)}.webp`,
  });

describe('createMemoryRepo', () => {
  it('info, поиск, фасеты, по id, фото; видео нет — null', async () => {
    const repo = makeRepo();
    expect(await repo.info()).toEqual({ source: 'fixtures', demo: true, count: 3, invalid: 0, generatedAt: null });
    const found = await repo.search({ district: ['vake'] }, 'dear', { offset: 0, limit: 10 });
    expect(found.total).toBe(2);
    expect(found.items.map((f) => f.id)).toEqual(['c', 'a']);
    const facets = await repo.facets({ district: ['vake'] });
    expect(facets.multi['district']).toEqual(
      expect.arrayContaining([
        { value: 'vake', count: 2 },
        { value: 'saburtalo', count: 1 },
      ]),
    );
    expect(await repo.byId('b')).toEqual(flats[1]);
    expect(await repo.byId('zzz')).toBeNull();
    expect(repo.photoUrl('a/1', 400)).toBe('/p/a/1-400.webp');
    expect(repo.videoUrl('x.mp4')).toBeNull();
  });

  it('типы фильтров и сортировок — из конфига', () => {
    const repo = makeRepo();
    // @ts-expect-error — такой сортировки нет в конфиге
    void repo.search({}, 'newest', { offset: 0, limit: 1 });
    // @ts-expect-error — у диапазона значение { min, max }, а не список
    void repo.search({ price: ['1'] }, 'cheap', { offset: 0, limit: 1 });
    expect(repo).toBeDefined();
  });
});

describe('createLazyRepo', () => {
  it('грузит источник один раз; ошибка не запоминается — «Повторить» грузит заново', async () => {
    let loads = 0;
    let fail = true;
    const lazy = createLazyRepo(() => {
      loads += 1;
      if (fail) return Promise.reject(new Error('offline'));
      return Promise.resolve(makeRepo());
    });
    expect(lazy.photoUrl('a', 400)).toBe(''); // источник ещё не загружен
    await expect(lazy.info()).rejects.toThrow('offline');
    fail = false;
    expect((await lazy.info()).count).toBe(3);
    expect((await lazy.search({}, 'cheap', { offset: 0, limit: 1 })).items[0]?.id).toBe('b');
    expect(lazy.photoUrl('a', 1080)).toBe('/p/a-1080.webp');
    expect(loads).toBe(2);
  });

  it('тип репозитория сохраняется', () => {
    const lazy: CatalogRepository<Flat, { district?: string[] }, 'cheap' | 'dear', 'fixtures'> = createLazyRepo(() =>
      Promise.resolve(makeRepo()),
    );
    expect(lazy).toBeDefined();
  });
});

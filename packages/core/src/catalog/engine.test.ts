import { describe, expect, it } from 'vitest';
import {
  computeFacets,
  countActive,
  createMemoryCatalog,
  filterItems,
  getPath,
  normalizeText,
  sortItems,
  todayIso,
} from './engine';
import { defineFilters, defineSorts } from './types';

// Нарочно не машины: ядро не должно знать про предметную область.
interface Flat {
  id: string;
  city: string;
  district: string;
  rooms: number | null;
  price: number | null;
  tags: string[];
  furnished: boolean | null;
  available_from: string | null;
  meta: { added: string };
  title: string;
}

const flats: Flat[] = [
  { id: 'a', city: 'Tbilisi', district: 'Vake', rooms: 2, price: 900, tags: ['balcony', 'parking'], furnished: true, available_from: '2026-12-10', meta: { added: '2026-11-01' }, title: 'Светлая квартира у парка' },
  { id: 'b', city: 'Tbilisi', district: 'Saburtalo', rooms: 1, price: 500, tags: ['balcony'], furnished: false, available_from: '2026-11-20', meta: { added: '2026-11-05' }, title: 'Студия рядом с метро' },
  { id: 'c', city: 'Batumi', district: 'Old Town', rooms: 3, price: 1200, tags: ['sea view', 'balcony', 'balcony'], furnished: true, available_from: null, meta: { added: '2026-10-20' }, title: 'Вид на море, ёлки во дворе' },
  { id: 'd', city: 'Batumi', district: 'New Boulevard', rooms: null, price: null, tags: [], furnished: null, available_from: '2026-12-01', meta: { added: '2026-11-10' }, title: 'Без цены' },
  { id: 'e', city: 'Tbilisi', district: 'Vake', rooms: 4, price: 2500, tags: ['parking'], furnished: true, available_from: '2027-01-15', meta: { added: '2026-11-12' }, title: 'Пентхаус' },
];

const filters = defineFilters<Flat>()([
  { id: 'q', kind: 'text', fields: ['title', 'district'], label: 'f.q' },
  { id: 'city', kind: 'multi', field: 'city', label: 'f.city' },
  { id: 'district', kind: 'multi', field: 'district', label: 'f.district', dependsOn: 'city', optionsSort: 'alpha' },
  { id: 'tags', kind: 'multi', field: 'tags', label: 'f.tags' },
  { id: 'rooms', kind: 'range', field: 'rooms', label: 'f.rooms' },
  { id: 'price', kind: 'range', field: 'price', label: 'f.price' },
  { id: 'furnished', kind: 'bool', field: 'furnished', label: 'f.furnished', match: { op: 'eq', value: true } },
  { id: 'soon', kind: 'bool', field: 'available_from', label: 'f.soon', match: { op: 'date_gte_today' } },
]);

const sorts = defineSorts<Flat>()([
  { id: 'newest', field: 'meta.added', dir: 'desc', label: 's.newest' },
  { id: 'price_asc', field: 'price', dir: 'asc', label: 's.price_asc' },
  { id: 'price_desc', field: 'price', dir: 'desc', label: 's.price_desc' },
]);

const ctx = { today: '2026-12-01' };
const ids = (xs: readonly Flat[]) => xs.map((x) => x.id);

describe('helpers', () => {
  it('getPath reads nested and returns null for missing', () => {
    expect(getPath(flats[0], 'meta.added')).toBe('2026-11-01');
    expect(getPath(flats[0], 'meta.nope')).toBeNull();
    expect(getPath(null, 'a.b')).toBeNull();
  });

  it('normalizeText lowercases, ё→е, collapses spaces', () => {
    expect(normalizeText('  Ёлки   ВО  дворе ')).toBe('елки во дворе');
  });

  it('todayIso uses local date parts', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('countActive ignores text filter', () => {
    expect(countActive(filters, { q: 'x', city: ['Batumi'], soon: true })).toBe(2);
  });
});

describe('filterItems', () => {
  it('no filters → everything', () => {
    expect(ids(filterItems(flats, filters, {}, ctx))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('multi on scalar field (OR inside, AND across)', () => {
    expect(ids(filterItems(flats, filters, { city: ['Batumi'] }, ctx))).toEqual(['c', 'd']);
    expect(ids(filterItems(flats, filters, { city: ['Tbilisi'], district: ['Vake'] }, ctx))).toEqual(['a', 'e']);
  });

  it('multi on array field matches any element', () => {
    expect(ids(filterItems(flats, filters, { tags: ['parking'] }, ctx))).toEqual(['a', 'e']);
    expect(ids(filterItems(flats, filters, { tags: ['sea view', 'parking'] }, ctx))).toEqual(['a', 'c', 'e']);
  });

  it('range is inclusive and drops nulls', () => {
    expect(ids(filterItems(flats, filters, { price: { min: 900, max: 1200 } }, ctx))).toEqual(['a', 'c']);
    expect(ids(filterItems(flats, filters, { price: { max: 600 } }, ctx))).toEqual(['b']);
    expect(ids(filterItems(flats, filters, { rooms: { min: 0 } }, ctx))).toEqual(['a', 'b', 'c', 'e']);
  });

  it('bool eq requires exact value (null does not match)', () => {
    expect(ids(filterItems(flats, filters, { furnished: true }, ctx))).toEqual(['a', 'c', 'e']);
  });

  it('bool date_gte_today keeps today and future', () => {
    expect(ids(filterItems(flats, filters, { soon: true }, ctx))).toEqual(['a', 'd', 'e']);
  });

  it('text: all tokens must match, case/ё-insensitive', () => {
    expect(ids(filterItems(flats, filters, { q: 'ЕЛКИ море' }, ctx))).toEqual(['c']);
    expect(ids(filterItems(flats, filters, { q: 'vake' }, ctx))).toEqual(['a', 'e']);
    expect(ids(filterItems(flats, filters, { q: 'vake море' }, ctx))).toEqual([]);
  });

  it('garbage in state is ignored, not thrown', () => {
    expect(ids(filterItems(flats, filters, { city: 'Batumi', price: 'cheap', furnished: 'yes' }, ctx))).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
  });
});

describe('computeFacets (honest)', () => {
  it('without filters counts everything; array values counted once per item', () => {
    const f = computeFacets(flats, filters, {}, ctx);
    expect(f.total).toBe(5);
    expect(f.multi['city']).toEqual([
      { value: 'Tbilisi', count: 3 },
      { value: 'Batumi', count: 2 },
    ]);
    expect(f.multi['tags']).toEqual([
      { value: 'balcony', count: 3 },
      { value: 'parking', count: 2 },
      { value: 'sea view', count: 1 },
    ]);
    expect(f.bool['furnished']).toBe(3);
    expect(f.range['price']).toEqual({ min: 500, max: 2500 });
  });

  it('facet of a selected filter ignores itself, others respect it', () => {
    const f = computeFacets(flats, filters, { city: ['Batumi'] }, ctx);
    expect(f.total).toBe(2);
    // марки/города: выбор Batumi не обнуляет Tbilisi
    expect(f.multi['city']).toEqual([
      { value: 'Tbilisi', count: 3 },
      { value: 'Batumi', count: 2 },
    ]);
    // районы: только Батуми, по алфавиту
    expect(f.multi['district']).toEqual([
      { value: 'New Boulevard', count: 1 },
      { value: 'Old Town', count: 1 },
    ]);
    expect(f.bool['furnished']).toBe(1);
    expect(f.range['price']).toEqual({ min: 1200, max: 1200 });
  });

  it('facet counts equal real result sizes when that value is added', () => {
    const state = { furnished: true as const, tags: ['balcony'] };
    const f = computeFacets(flats, filters, state, ctx);
    for (const { value, count } of f.multi['city'] ?? []) {
      expect(filterItems(flats, filters, { ...state, city: [value] }, ctx)).toHaveLength(count);
    }
    expect(filterItems(flats, filters, { ...state, soon: true }, ctx)).toHaveLength(f.bool['soon'] ?? -1);
  });

  it('items failing two filters do not leak into facets', () => {
    const f = computeFacets(flats, filters, { city: ['Batumi'], furnished: true }, ctx);
    // 'b' (Tbilisi, не меблирована) не прошла оба фильтра — нигде не считается
    expect(f.multi['city']).toEqual([
      { value: 'Tbilisi', count: 2 },
      { value: 'Batumi', count: 1 },
    ]);
  });
});

describe('sort & catalog', () => {
  it('sortItems: nested field, nulls last, stable', () => {
    expect(ids(sortItems(flats, sorts[0]))).toEqual(['e', 'd', 'b', 'a', 'c']);
    expect(ids(sortItems(flats, sorts[1]))).toEqual(['b', 'a', 'c', 'e', 'd']);
    expect(ids(sortItems(flats, sorts[2]))).toEqual(['e', 'c', 'a', 'b', 'd']);
  });

  it('split: today — upcoming ascending first, then past descending, nulls last', () => {
    // available_from: a 12-10, b 11-20 (прошла), c null, d 12-01 (сегодня), e 2027-01-15
    const soonest = { id: 'soonest', field: 'available_from', dir: 'asc', split: 'today', label: 's' } as const;
    expect(ids(sortItems(flats, soonest, ctx))).toEqual(['d', 'a', 'e', 'b', 'c']);
    // без split — обычная сортировка: прошедшая дата первой
    const plain = { id: 'plain', field: 'available_from', dir: 'asc', label: 's' } as const;
    expect(ids(sortItems(flats, plain, ctx))).toEqual(['b', 'd', 'a', 'e', 'c']);
    // «сегодня» сдвинулось: 12-01 уже прошла → в хвост, перед более старой 11-20
    expect(ids(sortItems(flats, soonest, { today: '2026-12-02' }))).toEqual(['a', 'e', 'd', 'b', 'c']);
    // несколько прошедших — самые свежие первыми
    expect(ids(sortItems(flats, soonest, { today: '2028-01-01' }))).toEqual(['e', 'a', 'd', 'b', 'c']);
  });

  it('memory catalog: split sort uses the catalog "today"', () => {
    const soonest = defineSorts<Flat>()([
      { id: 'soonest', field: 'available_from', dir: 'asc', split: 'today', label: 's' },
    ]);
    const cat = createMemoryCatalog(flats, { filters, sorts: soonest, getId: (f) => f.id, today: () => '2026-12-01' });
    expect(ids(cat.search({}, 'soonest', { offset: 0, limit: 10 }).items)).toEqual(['d', 'a', 'e', 'b', 'c']);
  });

  it('memory catalog: search pages, total, byId, unknown sort → first', () => {
    const cat = createMemoryCatalog(flats, { filters, sorts, getId: (f) => f.id, today: () => '2026-12-01' });
    const p1 = cat.search({ city: ['Tbilisi'] }, 'price_asc', { offset: 0, limit: 2 });
    expect(p1.total).toBe(3);
    expect(ids(p1.items)).toEqual(['b', 'a']);
    const p2 = cat.search({ city: ['Tbilisi'] }, 'price_asc', { offset: 2, limit: 2 });
    expect(ids(p2.items)).toEqual(['e']);
    expect(ids(cat.search({}, 'nope', { offset: 0, limit: 10 }).items)).toEqual(['e', 'd', 'b', 'a', 'c']);
    expect(cat.byId('c')?.city).toBe('Batumi');
    expect(cat.byId('zzz')).toBeNull();
    expect(cat.facets({}).total).toBe(5);
  });
});

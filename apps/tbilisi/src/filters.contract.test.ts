/**
 * Тест-контракт «конфиг фильтров ↔ данные» на фикстурах:
 * 1) каждое поле конфига есть у объявления (Listing = строка базы + производные);
 * 2) фасеты честные: счётчик варианта = сколько реально найдётся;
 * 3) район включает детей (Сабуртало → и Важа-Пшавела), поиск — по номеру, адресу и районам на любом языке;
 * 4) у каждого фильтра, единицы и сортировки есть подпись во всех словарях.
 */
import { describe, expect, it } from 'vitest';
import { computeFacets, createMemoryCatalog, fieldValues, filterItems, getPath, type FilterDef } from '@catalog-kit/core';
import { createFixtureListings } from './data/fixtures';
import { BEDS_BUCKETS, type Listing } from './data/listing';
import { listingFilters, listingSorts, SORT_IDS } from './filters.config';
import { translations, type AppLang } from './i18n/resources';

const defs: readonly FilterDef<Listing>[] = listingFilters;
const ctx = { today: '2026-12-08' };
const listings = createFixtureListings();
const catalog = createMemoryCatalog(listings, {
  filters: listingFilters,
  sorts: listingSorts,
  getId: (l) => String(l.id),
});
const all = { offset: 0, limit: 1000 };
const ids = (xs: readonly Listing[]) => xs.map((l) => l.id);
const LANGS = Object.keys(translations) as AppLang[];

describe('конфиг ↔ объявление', () => {
  it('id фильтров уникальны, годятся для URL и не заняты служебными параметрами', () => {
    const fids = listingFilters.map((d) => d.id);
    expect(new Set(fids).size).toBe(fids.length);
    for (const id of fids) expect(id).toMatch(/^[a-z]+$/);
    for (const reserved of ['sort', 'page', 'view']) expect(fids).not.toContain(reserved);
  });

  it('поля фильтров и сортировок есть у каждого объявления', () => {
    const sample = listings[0];
    expect(sample).toBeDefined();
    if (!sample) return;
    for (const def of defs) {
      for (const f of def.kind === 'text' ? def.fields : [def.field]) expect(f in sample, f).toBe(true);
    }
    for (const s of listingSorts) expect(s.field in sample, s.field).toBe(true);
    expect(new Set(SORT_IDS).size).toBe(SORT_IDS.length);
  });

  it('подписи фильтров, единиц и сортировок — во всех словарях', () => {
    const keys = [
      ...defs.map((d) => d.label),
      ...defs.flatMap((d) => (d.kind === 'range' && d.unit ? [d.unit] : [])),
      ...listingSorts.map((s) => s.label),
    ];
    for (const lang of LANGS) for (const k of keys) expect(typeof getPath(translations[lang], k), `${lang}: ${k}`).toBe('string');
  });
});

describe('конфиг ↔ движок на фикстурах', () => {
  it.each(defs.filter((d) => d.kind === 'multi').map((d) => [d.id, d] as const))(
    'multi «%s»: счётчик варианта = размер выдачи, в выдаче есть значение',
    (id, def) => {
      const facet = computeFacets(listings, listingFilters, {}, ctx).multi[id] ?? [];
      expect(facet.length).toBeGreaterThan(1);
      for (const { value, count } of facet) {
        const res = filterItems(listings, listingFilters, { [id]: [value] }, ctx);
        expect(res.length, `${id}=${value}`).toBe(count);
        for (const l of res) expect(fieldValues(l, def.field)).toContain(value);
      }
    },
  );

  it('район включает детей: Сабуртало = свои + Важа-Пшавела', () => {
    const own = listings.filter((l) => l.district === 'saburtalo');
    const child = listings.filter((l) => l.district === 'vazha-pshavela');
    expect(own.length).toBeGreaterThan(0);
    expect(child.length).toBeGreaterThan(0);
    const res = filterItems(listings, listingFilters, { district: ['saburtalo'] }, ctx);
    expect(ids(res).sort()).toEqual(ids([...own, ...child]).sort());
    // выбран только ребёнок — родитель не подмешивается
    expect(ids(filterItems(listings, listingFilters, { district: ['vazha-pshavela'] }, ctx)).sort()).toEqual(
      ids(child).sort(),
    );
  });

  it('спальни: корзины покрывают все объявления; студия и 4+ есть в фикстурах', () => {
    const facet = computeFacets(listings, listingFilters, {}, ctx).multi.beds ?? [];
    const values = facet.map((f) => f.value);
    for (const v of values) expect(BEDS_BUCKETS as readonly string[]).toContain(v);
    expect(values).toContain('studio');
    expect(values).toContain('4+');
    expect(facet.reduce((s, f) => s + f.count, 0)).toBe(listings.length);
  });

  it('переключатели: без комиссии / новый ремонт / с животными', () => {
    const facets = computeFacets(listings, listingFilters, {}, ctx);
    const cases = [
      ['nofee', (l: Listing) => l.commission_pct === 0],
      ['reno', (l: Listing) => l.renovation === 'new'],
      ['pets', (l: Listing) => l.pets_allowed === true],
    ] as const;
    for (const [id, pred] of cases) {
      const expected = listings.filter(pred);
      expect(expected.length, id).toBeGreaterThan(0);
      expect(expected.length, id).toBeLessThan(listings.length);
      expect(facets.bool[id], id).toBe(expected.length);
      expect(ids(filterItems(listings, listingFilters, { [id]: true }, ctx)).sort(), id).toEqual(ids(expected).sort());
    }
  });

  it('цена в долларах: диапазон включает границы', () => {
    const res = filterItems(listings, listingFilters, { price: { min: 600, max: 1200 } }, ctx);
    expect(res.length).toBeGreaterThan(0);
    for (const l of res) expect(l.price_usd >= 600 && l.price_usd <= 1200).toBe(true);
    expect(res.length).toBe(listings.filter((l) => l.price_usd >= 600 && l.price_usd <= 1200).length);
  });

  it('поиск: номер, «#номер», адрес и район на любом языке', () => {
    const first = listings[0];
    expect(first).toBeDefined();
    if (!first) return;
    for (const q of [String(first.id), `#${String(first.id)}`]) {
      expect(ids(filterItems(listings, listingFilters, { q }, ctx))).toEqual([first.id]);
    }
    const sab = filterItems(listings, listingFilters, { district: ['saburtalo'] }, ctx);
    for (const q of ['Сабуртало', 'saburtalo', 'საბურთალო']) {
      const res = filterItems(listings, listingFilters, { q }, ctx);
      for (const l of sab) expect(ids(res), q).toContain(l.id);
    }
    const street = first.address.en.split(/\s+\d/)[0] ?? first.address.en;
    expect(filterItems(listings, listingFilters, { q: street }, ctx).length).toBeGreaterThan(0);
  });

  it('сортировки: новые сверху (по listed_ts), цена по возрастанию и убыванию, площадь по убыванию', () => {
    const newest = catalog.search({}, 'newest', all).items.map((l) => l.listed_ts);
    expect(newest).toEqual([...newest].sort((a, b) => b - a));
    const asc = catalog.search({}, 'price_asc', all).items.map((l) => l.price_usd);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = catalog.search({}, 'price_desc', all).items.map((l) => l.price_usd);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
    const area = catalog
      .search({}, 'area_desc', all)
      .items.map((l) => l.area_m2)
      .filter((a): a is number => a !== null);
    expect(area).toEqual([...area].sort((a, b) => b - a));
  });
});

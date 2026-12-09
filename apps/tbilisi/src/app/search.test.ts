import { parseFlatSearch, stringifyFlatSearch } from '@catalog-kit/core';
import { describe, expect, it } from 'vitest';
import { pickFilters, validateCatalogSearch } from './search';

describe('search-параметры каталога', () => {
  it('разбирает пересланную ссылку', () => {
    const raw = parseFlatSearch(
      '?q=%D0%B2%D0%B0%D0%BA%D0%B5&district=vake,vazha-pshavela&price=500-1200&beds=1,4%2B&area=40-&floor=-10&reno=1&pets=1&nofee=1&sort=price_asc&page=2&view=map',
    );
    expect(validateCatalogSearch(raw)).toEqual({
      q: 'ваке',
      district: ['vake', 'vazha-pshavela'],
      price: { min: 500, max: 1200 },
      beds: ['1', '4+'],
      area: { min: 40 },
      floor: { max: 10 },
      reno: true,
      pets: true,
      nofee: true,
      sort: 'price_asc',
      page: 2,
      view: 'map',
    });
  });

  it('мусор и чужие ключи пропадают', () => {
    expect(
      validateCatalogSearch(parseFlatSearch('?sort=cheapest&page=-1&price=abc&nofee=yes&view=grid&utm_source=tg')),
    ).toEqual({});
  });

  it('туда и обратно через адрес', () => {
    const state = validateCatalogSearch({ district: ['saburtalo'], beds: '4+', price: '-900', nofee: '1', sort: 'area_desc' });
    expect(validateCatalogSearch(parseFlatSearch(stringifyFlatSearch(state)))).toEqual(state);
    expect(stringifyFlatSearch(state)).toBe('?district=saburtalo&price=-900&beds=4%2B&nofee=1&sort=area_desc');
  });

  it('pickFilters убирает sort, page и view', () => {
    expect(pickFilters({ district: ['vake'], sort: 'newest', page: 3, view: 'map' })).toEqual({ district: ['vake'] });
  });
});

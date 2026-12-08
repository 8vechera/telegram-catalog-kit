import { parseFlatSearch, stringifyFlatSearch } from '@catalog-kit/core';
import { describe, expect, it } from 'vitest';
import { pickFilters, validateCatalogSearch } from './search';

describe('catalog search params', () => {
  it('parses a shared link', () => {
    const raw = parseFlatSearch(
      '?q=camry&make=TOYOTA,LEXUS&price=-15000&mileage=0-60000&runs=1&damage=%D0%BF%D0%B5%D1%80%D0%B5%D0%B4%D0%BD%D1%8F%D1%8F%20%D1%87%D0%B0%D1%81%D1%82%D1%8C&sort=price_asc&page=2',
    );
    expect(validateCatalogSearch(raw)).toEqual({
      q: 'camry',
      make: ['TOYOTA', 'LEXUS'],
      price: { max: 15000 },
      mileage: { min: 0, max: 60000 },
      runs: true,
      damage: ['передняя часть'],
      sort: 'price_asc',
      page: 2,
    });
  });

  it('drops junk and unknown keys', () => {
    expect(validateCatalogSearch(parseFlatSearch('?sort=cheapest&page=-1&year=abc&runs=yes&utm_source=tg'))).toEqual({});
  });

  it('round-trips through the URL', () => {
    const state = validateCatalogSearch({
      make: ['LAND ROVER'],
      year: '2015-2020',
      upcoming: '1',
      sort: 'year_desc',
    });
    expect(validateCatalogSearch(parseFlatSearch(stringifyFlatSearch(state)))).toEqual(state);
    expect(stringifyFlatSearch(state)).toBe('?make=LAND%20ROVER&year=2015-2020&upcoming=1&sort=year_desc');
  });

  it('pickFilters strips sort and page', () => {
    expect(pickFilters({ make: ['BMW'], sort: 'newest', page: 3 })).toEqual({ make: ['BMW'] });
  });
});

import { describe, expect, it } from 'vitest';
import { defineFilters } from './types';
import { dependentsOf, withFilter, withoutFilters, withoutValue } from './state';
import { compactSearch } from './url';

interface Item {
  country: string;
  city: string;
  district: string;
  price: number;
}

const defs = defineFilters<Item>()([
  { id: 'country', kind: 'multi', field: 'country', label: 'c' },
  { id: 'city', kind: 'multi', field: 'city', label: 'ci', dependsOn: 'country' },
  { id: 'district', kind: 'multi', field: 'district', label: 'd', dependsOn: 'city' },
  { id: 'price', kind: 'range', field: 'price', label: 'p' },
]);

describe('filter state helpers', () => {
  it('dependentsOf is transitive', () => {
    expect(dependentsOf(defs, 'country')).toEqual(['city', 'district']);
    expect(dependentsOf(defs, 'price')).toEqual([]);
  });

  it('withFilter sets values and clears dependents when parent empties', () => {
    const s = { country: ['GE'], city: ['Tbilisi'], district: ['Vake'], sort: 'new' };
    expect(compactSearch(withFilter(defs, s, 'country', ['GE', 'AM']))).toEqual({ ...s, country: ['GE', 'AM'] });
    expect(compactSearch(withFilter(defs, s, 'country', undefined))).toEqual({ sort: 'new' });
    expect(compactSearch(withFilter(defs, s, 'price', { max: 10 }))).toEqual({ ...s, price: { max: 10 } });
  });

  it('withoutValue removes one value; last one clears with dependents', () => {
    const s = { country: ['GE', 'AM'], city: ['Yerevan'] };
    expect(compactSearch(withoutValue(defs, s, 'country', 'GE'))).toEqual({ country: ['AM'], city: ['Yerevan'] });
    expect(compactSearch(withoutValue(defs, { country: ['GE'], city: ['X'] }, 'country', 'GE'))).toEqual({});
  });

  it('withoutFilters keeps non-filter keys', () => {
    expect(compactSearch(withoutFilters(defs, { country: ['GE'], price: { min: 1 }, sort: 'cheap' }))).toEqual({
      sort: 'cheap',
    });
  });
});

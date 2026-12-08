import { describe, expect, it } from 'vitest';
import { z } from 'zod/mini';
import { defineFilters } from './types';
import {
  compactSearch,
  enumParam,
  filterSearchShape,
  flagParam,
  listParam,
  pageParam,
  parseFlatSearch,
  rangeParam,
  stringifyFlatSearch,
  textParam,
} from './url';

describe('parseFlatSearch / stringifyFlatSearch', () => {
  it('parses plain and encoded values, skips broken ones', () => {
    expect(parseFlatSearch('?q=camry%20se&make=TOYOTA,LEXUS&bad=%E0%A4%A&x')).toEqual({
      q: 'camry se',
      make: 'TOYOTA,LEXUS',
      x: '',
    });
    expect(parseFlatSearch('')).toEqual({});
    expect(parseFlatSearch('?a=1+2')).toEqual({ a: '1 2' });
  });

  it('stringifies lists, ranges, flags, numbers; drops empties', () => {
    const s = stringifyFlatSearch({
      q: 'camry se',
      make: ['TOYOTA', 'LAND ROVER'],
      year: { min: 2015, max: 2020 },
      price: { max: 15000 },
      runs: true,
      off: false,
      empty: [],
      none: undefined,
      page: 2,
    });
    expect(s).toBe('?q=camry%20se&make=TOYOTA,LAND%20ROVER&year=2015-2020&price=-15000&runs=1&page=2');
    expect(stringifyFlatSearch({})).toBe('');
  });

  it('round-trips Cyrillic values', () => {
    const s = stringifyFlatSearch({ damage: ['передняя часть', 'левая сторона'] });
    expect(parseFlatSearch(s)).toEqual({ damage: 'передняя часть,левая сторона' });
  });
});

describe('param schemas', () => {
  it('listParam: string or array, trims, dedupes, empty → undefined', () => {
    expect(listParam().parse('A, B,A,,')).toEqual(['A', 'B']);
    expect(listParam().parse(['X'])).toEqual(['X']);
    expect(listParam().parse('')).toBeUndefined();
    expect(listParam().parse(42)).toBeUndefined();
  });

  it('rangeParam: open ends, swap, objects, garbage', () => {
    expect(rangeParam().parse('2015-2020')).toEqual({ min: 2015, max: 2020 });
    expect(rangeParam().parse('-15000')).toEqual({ max: 15000 });
    expect(rangeParam().parse('5000-')).toEqual({ min: 5000 });
    expect(rangeParam().parse('2020-2015')).toEqual({ min: 2015, max: 2020 });
    expect(rangeParam().parse({ min: 1 })).toEqual({ min: 1 });
    expect(rangeParam().parse('abc')).toBeUndefined();
    expect(rangeParam().parse('-')).toBeUndefined();
  });

  it('flag/text/page/enum', () => {
    expect(flagParam().parse('1')).toBe(true);
    expect(flagParam().parse(true)).toBe(true);
    expect(flagParam().parse('0')).toBeUndefined();
    expect(textParam().parse('  hi  ')).toBe('hi');
    expect(textParam().parse('   ')).toBeUndefined();
    expect(pageParam().parse('3')).toBe(3);
    expect(pageParam().parse('1')).toBeUndefined();
    expect(pageParam().parse('2.5')).toBeUndefined();
    expect(pageParam(10).parse('999')).toBe(10);
    expect(enumParam(['a', 'b']).parse('b')).toBe('b');
    expect(enumParam(['a', 'b']).parse('zzz')).toBeUndefined();
  });
});

describe('filterSearchShape: URL → state → URL round trip', () => {
  interface Item {
    city: string;
    price: number;
    ok: boolean;
    title: string;
  }
  const defs = defineFilters<Item>()([
    { id: 'q', kind: 'text', fields: ['title'], label: 'q' },
    { id: 'city', kind: 'multi', field: 'city', label: 'city' },
    { id: 'price', kind: 'range', field: 'price', label: 'price' },
    { id: 'ok', kind: 'bool', field: 'ok', label: 'ok', match: { op: 'eq', value: true } },
  ]);
  const schema = z.object({ ...filterSearchShape(defs), sort: enumParam(['new', 'cheap']), page: pageParam() });

  it('parses a URL and survives junk', () => {
    const raw = parseFlatSearch('?q=x&city=A,B&price=10-20&ok=1&sort=bad&page=oops&extra=1');
    expect(compactSearch(schema.parse(raw))).toEqual({ q: 'x', city: ['A', 'B'], price: { min: 10, max: 20 }, ok: true });
  });

  it('state → URL → state is identity', () => {
    const state = { q: 'x y', city: ['A', 'B C'], price: { max: 20 }, ok: true as const, sort: 'cheap' as const, page: 3 };
    const back = compactSearch(schema.parse(parseFlatSearch(stringifyFlatSearch(state))));
    expect(back).toEqual(state);
  });
});

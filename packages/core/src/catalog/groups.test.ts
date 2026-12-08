import { describe, expect, it } from 'vitest';
import { computeFacets, filterItems, groupMap, groupOf } from './engine';
import { defineFilters, OTHER_GROUP } from './types';

interface Item {
  id: string;
  make: string;
  damage: string[];
}

const filters = defineFilters<Item>()([
  { id: 'make', kind: 'multi', field: 'make', label: 'make' },
  {
    id: 'damage',
    kind: 'multi',
    field: 'damage',
    label: 'damage',
    groups: [
      { id: 'body', label: 'g.body', values: ['перед', 'зад', 'левая'] },
      { id: 'tech', label: 'g.tech', values: ['двигатель'] },
    ],
    otherGroupLabel: 'g.other',
  },
]);

const items: Item[] = [
  { id: '1', make: 'A', damage: ['перед', 'зад'] }, // две части кузова — группа считается один раз
  { id: '2', make: 'A', damage: ['двигатель'] },
  { id: '3', make: 'B', damage: ['перед', 'двигатель'] },
  { id: '4', make: 'B', damage: ['пожар'] }, // нет в группах → «прочее»
  { id: '5', make: 'B', damage: [] },
];
const ctx = { today: '2026-12-01' };

describe('группы вариантов multi-фильтра', () => {
  it('groupOf: значение → группа, неизвестное → OTHER_GROUP', () => {
    const damage = filters[1];
    const map = groupMap(damage);
    expect(map).not.toBeNull();
    if (!map) return;
    expect(groupOf(map, 'зад')).toBe('body');
    expect(groupOf(map, 'двигатель')).toBe('tech');
    expect(groupOf(map, 'пожар')).toBe(OTHER_GROUP);
    expect(groupMap(filters[0])).toBeNull();
  });

  it('счётчик группы — машины хотя бы с одним значением группы (не сумма значений)', () => {
    const f = computeFacets(items, filters, {}, ctx);
    expect(f.groups['damage']).toEqual({ body: 2, tech: 2, [OTHER_GROUP]: 1 });
    // по значениям — как раньше
    expect(Object.fromEntries((f.multi['damage'] ?? []).map((o) => [o.value, o.count]))).toEqual({
      перед: 2,
      зад: 1,
      двигатель: 2,
      пожар: 1,
    });
    expect(f.groups['make']).toBeUndefined();
  });

  it('честно: группы считаются с учётом остальных фильтров, но без своего', () => {
    const f = computeFacets(items, filters, { make: ['B'], damage: ['двигатель'] }, ctx);
    expect(f.groups['damage']).toEqual({ body: 1, tech: 1, [OTHER_GROUP]: 1 });
    expect(f.total).toBe(1);
  });

  it('выбор «всей группы» = выбор её значений (ИЛИ внутри фильтра)', () => {
    const got = filterItems(items, filters, { damage: ['перед', 'зад', 'левая'] }, ctx).map((i) => i.id);
    expect(got).toEqual(['1', '3']);
  });
});

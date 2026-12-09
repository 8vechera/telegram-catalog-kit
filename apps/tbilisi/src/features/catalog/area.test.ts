import { describe, expect, it } from 'vitest';
import { activeFilterCount, areaBox, hasArea, withArea, withoutArea } from './area';

const area = { lat: { min: 41.7, max: 41.75 }, lng: { min: 44.73, max: 44.8 } };

describe('фильтр «Эта область»', () => {
  it('задан / не задан; прямоугольник — только при обеих координатах', () => {
    expect(hasArea({})).toBe(false);
    expect(areaBox({})).toBeNull();
    const s = withArea({ beds: ['2'] }, area);
    expect(hasArea(s)).toBe(true);
    expect(areaBox(s)).toEqual({ west: 44.73, south: 41.7, east: 44.8, north: 41.75 });
    expect(hasArea({ lat: { min: 41.7 } })).toBe(true);
    expect(areaBox({ lat: { min: 41.7, max: 41.75 } })).toBeNull();
  });

  it('снять область — остальные фильтры на месте', () => {
    const s = withoutArea(withArea({ beds: ['2'], nofee: true }, area));
    expect(hasArea(s)).toBe(false);
    expect(s.beds).toEqual(['2']);
    expect(s.nofee).toBe(true);
  });

  it('в счётчике на кнопке «Фильтры» область — один фильтр, а не два', () => {
    expect(activeFilterCount({})).toBe(0);
    expect(activeFilterCount(withArea({}, area))).toBe(1);
    expect(activeFilterCount(withArea({ beds: ['2'], nofee: true }, area))).toBe(3);
  });
});

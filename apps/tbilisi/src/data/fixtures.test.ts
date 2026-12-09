import { describe, expect, it } from 'vitest';
import { createFixtureRows, createFixtureSource, FIXTURE_DISTRICTS, fixturePhotoUrl } from './fixtures';

describe('фикстуры (выдуманные квартиры)', () => {
  const rows = createFixtureRows();

  it('30 квартир, детерминированно, номера 3101–3130 без повторов', () => {
    expect(rows).toHaveLength(30);
    expect(createFixtureRows()).toEqual(rows);
    const ids = rows.map((r) => r.id).sort((a, b) => a - b);
    expect(ids[0]).toBe(3101);
    expect(ids.at(-1)).toBe(3130);
    expect(new Set(ids).size).toBe(30);
  });

  it('новые сверху; районы из справочника', () => {
    const ts = rows.map((r) => Date.parse(r.listed_at));
    expect(ts).toEqual([...ts].sort((a, b) => b - a));
    const slugs = new Set(FIXTURE_DISTRICTS.map((d) => d.slug));
    for (const r of rows) expect(slugs.has(r.district), r.district).toBe(true);
  });

  it('разнообразие для фильтров: студии и 4+, без комиссии и с ней, точный адрес и зона, новый ремонт, животные', () => {
    expect(rows.some((r) => r.bedrooms === 0)).toBe(true);
    expect(rows.some((r) => r.bedrooms >= 4)).toBe(true);
    expect(rows.some((r) => r.commission_pct === 0)).toBe(true);
    expect(rows.some((r) => r.commission_pct !== null && r.commission_pct > 0)).toBe(true);
    expect(rows.some((r) => r.location_precision === 'exact')).toBe(true);
    expect(rows.some((r) => r.location_precision === 'approximate')).toBe(true);
    expect(rows.some((r) => r.renovation === 'new')).toBe(true);
    expect(rows.some((r) => r.pets_allowed === true)).toBe(true);
  });

  it('фото — SVG-заглушки «DEMO», не файлы', () => {
    const url = fixturePhotoUrl('3101/01', 400);
    expect(url.startsWith('data:image/svg+xml,')).toBe(true);
    expect(decodeURIComponent(url)).toContain('DEMO');
  });

  it('источник: демо, курс из контракта, справочник районов', async () => {
    const { repo, reference } = createFixtureSource();
    const info = await repo.info();
    expect(info).toMatchObject({ source: 'fixtures', demo: true, count: 30, invalid: 0 });
    expect(reference.fx).toEqual({ rate_date: '2026-12-07', usd_gel: 2.5902 });
    expect(reference.districts).toHaveLength(12);
  });
});

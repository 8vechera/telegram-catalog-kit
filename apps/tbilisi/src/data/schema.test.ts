import { describe, expect, it } from 'vitest';
import { createFixtureRows, FIXTURE_DISTRICTS } from './fixtures';
import { bedsBucket, districtChain, indexDistricts, toListing } from './listing';
import { DistrictRowSchema, FxRateRowSchema, ListingRowSchema, LocalFileSchema, type ListingRow } from './schema';

const row = (): ListingRow => {
  const r = createFixtureRows(1)[0];
  if (!r) throw new Error('fixture');
  return structuredClone(r);
};

describe('схема строки listings (DATA-CONTRACT.md)', () => {
  it('фикстуры проходят схему', () => {
    for (const r of createFixtureRows()) expect(ListingRowSchema.safeParse(r).success, String(r.id)).toBe(true);
  });

  it('этаж не выше этажности; радиус только у примерной зоны', () => {
    expect(ListingRowSchema.safeParse({ ...row(), floor: 9, floors_total: 5 }).success).toBe(false);
    expect(
      ListingRowSchema.safeParse({ ...row(), location_precision: 'exact', location_radius_m: 500 }).success,
    ).toBe(false);
    expect(
      ListingRowSchema.safeParse({ ...row(), location_precision: 'approximate', location_radius_m: null }).success,
    ).toBe(false);
  });

  it('тексты — на всех трёх языках, непустые', () => {
    expect(ListingRowSchema.safeParse({ ...row(), address: { ru: 'ул. X', en: 'X St' } }).success).toBe(false);
    expect(ListingRowSchema.safeParse({ ...row(), description: { ru: '', en: 'x', ka: 'x' } }).success).toBe(false);
  });

  it('дата — ISO со смещением, как отдаёт PostgREST (и с долями секунды)', () => {
    expect(ListingRowSchema.safeParse({ ...row(), listed_at: '2026-11-18T13:18:23+00:00' }).success).toBe(true);
    expect(ListingRowSchema.safeParse({ ...row(), listed_at: '2026-11-18T13:18:23.123456+00:00' }).success).toBe(true);
    expect(ListingRowSchema.safeParse({ ...row(), listed_at: '18.11.2026' }).success).toBe(false);
  });

  it('путь фото — <id>/<NN>', () => {
    const r = row();
    expect(ListingRowSchema.safeParse({ ...r, listing_photos: [{ position: 0, path: '../x', w: 1, h: 1 }] }).success).toBe(false);
  });

  it('районы, курс, корень выгрузки', () => {
    for (const d of FIXTURE_DISTRICTS) expect(DistrictRowSchema.safeParse(d).success).toBe(true);
    expect(FxRateRowSchema.safeParse({ rate_date: '2026-12-07', usd_gel: 2.5902 }).success).toBe(true);
    expect(FxRateRowSchema.safeParse({ rate_date: '2026-12-07', usd_gel: 0 }).success).toBe(false);
    expect(
      LocalFileSchema.safeParse({
        schema_version: 1,
        generated_at: '2026-12-07T10:00:00+00:00',
        select: 'id',
        listings: [],
        districts: [],
      }).success,
    ).toBe(true);
    expect(LocalFileSchema.safeParse({ schema_version: 2 }).success).toBe(false);
  });
});

describe('объявление каталога (toListing)', () => {
  const index = indexDistricts(FIXTURE_DISTRICTS);

  it('спальни → корзина фильтра', () => {
    expect([0, 1, 2, 3, 4, 7].map(bedsBucket)).toEqual(['studio', '1', '2', '3', '4+', '4+']);
  });

  it('район включает родителя: Важа-Пшавела → и Сабуртало', () => {
    expect(districtChain('vazha-pshavela', index)).toEqual(['vazha-pshavela', 'saburtalo']);
    expect(districtChain('vake', index)).toEqual(['vake']);
    expect(districtChain('unknown', index)).toEqual(['unknown']);
  });

  it('поиск — по номеру, адресу и районам на всех языках; фото — по position', () => {
    const r = { ...row(), district: 'vazha-pshavela' };
    r.listing_photos = [...r.listing_photos].reverse();
    const l = toListing(r, index);
    expect(l.areas).toEqual(['vazha-pshavela', 'saburtalo']);
    expect(l.search_text).toContain(`#${String(r.id)}`);
    for (const s of ['Сабуртало', 'Saburtalo', 'საბურთალო', 'ვაჟა-ფშაველა', r.address.ka]) expect(l.search_text).toContain(s);
    expect(l.listing_photos.map((p) => p.position)).toEqual([...l.listing_photos.map((p) => p.position)].sort((a, b) => a - b));
    expect(l.listed_ts).toBe(Date.parse(r.listed_at));
  });
});

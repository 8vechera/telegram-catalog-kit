/**
 * Объявление в каталоге = строка базы (ListingRow) + производные поля для фильтров и сортировок движка ядра.
 * Производные считаются один раз при загрузке (toListing), источник их не присылает.
 */
import { DATA_LANGS, type Lang } from './constants';
import type { DistrictRow, ListingRow } from './schema';

/** Корзина фильтра «Спальни»: 1 / 2 / 3 / 4+, студия — отдельно (0 спален). */
export const BEDS_BUCKETS = ['studio', '1', '2', '3', '4+'] as const;
export type BedsBucket = (typeof BEDS_BUCKETS)[number];

export interface Listing extends ListingRow {
  /** Ключ фильтра «Район»: сам район и его предки (Важа-Пшавела → и Сабуртало): выбор района включает детей. */
  areas: string[];
  beds: BedsBucket;
  /** listed_at в мс — сортировка «сначала новые» (строки ISO с разными долями секунды сравнивать нельзя). */
  listed_ts: number;
  /** Текст для поиска «район, улица, номер объекта»: номер (и «#номер»), адрес и районы на всех языках. */
  search_text: string;
}

export function bedsBucket(bedrooms: number): BedsBucket {
  if (bedrooms <= 0) return 'studio';
  if (bedrooms >= 4) return '4+';
  return String(bedrooms) as BedsBucket;
}

/** Справочник районов по slug. */
export type DistrictIndex = ReadonlyMap<string, DistrictRow>;

export function indexDistricts(districts: readonly DistrictRow[]): DistrictIndex {
  return new Map(districts.map((d) => [d.slug, d]));
}

/** Район и его предки (без циклов): `vazha-pshavela` → [`vazha-pshavela`, `saburtalo`]. */
export function districtChain(slug: string, index: DistrictIndex): string[] {
  const chain: string[] = [];
  let cur: string | null = slug;
  while (cur !== null && !chain.includes(cur)) {
    chain.push(cur);
    cur = index.get(cur)?.parent_slug ?? null;
  }
  return chain;
}

/** Строка базы → объявление каталога (фото — по position). */
export function toListing(row: ListingRow, index: DistrictIndex): Listing {
  const areas = districtChain(row.district, index);
  const names = areas.flatMap((s) => {
    const d = index.get(s);
    return d ? DATA_LANGS.map((l) => d.name[l]) : [s];
  });
  const search_text = [String(row.id), `#${String(row.id)}`, ...DATA_LANGS.map((l) => row.address[l]), ...names].join(' ');
  return {
    ...row,
    listing_photos: row.listing_photos.slice().sort((a, b) => a.position - b.position),
    areas,
    beds: bedsBucket(row.bedrooms),
    listed_ts: Date.parse(row.listed_at),
    search_text,
  };
}

/** Название района на языке интерфейса; района нет в справочнике — slug как есть. */
export function districtName(slug: string, index: DistrictIndex, lang: Lang): string {
  return index.get(slug)?.name[lang] ?? slug;
}

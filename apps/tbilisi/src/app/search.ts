/**
 * Search-параметры каталога: фильтры + сортировка + страница + вид (список / карта). Источник правды — URL: ссылку
 * можно переслать, «назад» возвращает прежние фильтры. Формат — короткий (core/catalog/url.ts):
 *   #/?district=vake,saburtalo&price=500-1200&beds=1,2&nofee=1&sort=price_asc&view=map
 * «Эта область» на карте — `lat=41.7-41.75&lng=44.73-44.8` (два диапазона, features/catalog/area.ts).
 */
import { compactSearch, enumParam, filterSearchShape, pageParam } from '@catalog-kit/core';
import { z } from 'zod/mini';
import { listingFilters, SORT_IDS, type ListingFilters, type SortId } from '../filters.config';

export const VIEWS = ['map'] as const;

export type CatalogSearch = ListingFilters & {
  sort?: SortId;
  /** Сколько страниц по 24 показано («Показать ещё»); 1 — без параметра. */
  page?: number;
  /** `map` — вид «Карта» (features/catalog/MapView.tsx); список — без параметра. */
  view?: (typeof VIEWS)[number];
};

const catalogSearchSchema = z.object({
  ...filterSearchShape(listingFilters),
  sort: enumParam(SORT_IDS),
  page: pageParam(),
  view: enumParam(VIEWS),
});

/** validateSearch маршрута `/`: мусор в адресе не роняет страницу — параметр просто пропадает. */
export function validateCatalogSearch(raw: Record<string, unknown>): CatalogSearch {
  return compactSearch(catalogSearchSchema.parse(raw));
}

/** Только фильтры (без sort / page / view) — ключ кэша для фасетов и страниц. */
export function pickFilters(search: CatalogSearch): ListingFilters {
  const { sort: _sort, page: _page, view: _view, ...filters } = search;
  return filters;
}

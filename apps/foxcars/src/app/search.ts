/**
 * Search-параметры каталога: фильтры + сортировка + страница. Источник правды — URL
 * (ссылку можно переслать, «назад» возвращает прежние фильтры).
 */
import { compactSearch, enumParam, filterSearchShape, pageParam } from '@catalog-kit/core';
import { z } from 'zod/mini';
import { carFilters, SORT_IDS, type CarFilters, type SortId } from '../filters.config';

export type CatalogSearch = CarFilters & {
  sort?: SortId;
  /** Сколько страниц по 24 показано («Показать ещё»); 1 — без параметра. */
  page?: number;
};

const catalogSearchSchema = z.object({
  ...filterSearchShape(carFilters),
  sort: enumParam(SORT_IDS),
  page: pageParam(),
});

/** validateSearch маршрута `/`: мусор в адресе не роняет страницу — параметр просто пропадает. */
export function validateCatalogSearch(raw: Record<string, unknown>): CatalogSearch {
  return compactSearch(catalogSearchSchema.parse(raw));
}

/** Только фильтры (без sort/page) — ключ кэша для фасетов и страниц. */
export function pickFilters(search: CatalogSearch): CarFilters {
  const { sort: _sort, page: _page, ...filters } = search;
  return filters;
}

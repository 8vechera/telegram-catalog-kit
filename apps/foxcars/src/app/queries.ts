import { keepPreviousData, queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import type { CarsRepository } from '../data/repo';
import type { Car } from '../data/schema';
import { DEFAULT_SORT, PAGE_SIZE, type CarFilters } from '../filters.config';
import { useRepo } from './repo-context';
import { pickFilters, type CatalogSearch } from './search';

export const queryKeys = {
  info: ['repo', 'info'] as const,
  page: (filters: CarFilters, sort: string, page: number) => ['cars', 'page', filters, sort, page] as const,
  facets: (filters: CarFilters) => ['cars', 'facets', filters] as const,
  car: (id: string) => ['cars', 'one', id] as const,
};

export function useRepoInfo() {
  const repo = useRepo();
  return useQuery({ queryKey: queryKeys.info, queryFn: () => repo.info(), staleTime: Infinity });
}

export interface CatalogData {
  items: Car[];
  total: number | undefined;
  /** Первая загрузка (данных ещё нет). */
  isPending: boolean;
  isError: boolean;
  /** Догружается следующая страница. */
  isLoadingMore: boolean;
  /** Показаны прошлые результаты, пока считаются новые (фильтры только что поменялись). */
  isStale: boolean;
  refetch: () => void;
}

/**
 * Страницы 1..N из URL — отдельными запросами (каждая кэшируется: «Показать ещё» грузит только
 * новую, ссылка с page=3 грузит три). Фасеты — отдельным запросом.
 */
export function useCatalog(search: CatalogSearch): CatalogData {
  const repo = useRepo();
  const filters = pickFilters(search);
  const sort = search.sort ?? DEFAULT_SORT;
  const pageCount = search.page ?? 1;

  return useQueries({
    queries: Array.from({ length: pageCount }, (_, i) => ({
      queryKey: queryKeys.page(filters, sort, i),
      queryFn: () => repo.search(filters, sort, { offset: i * PAGE_SIZE, limit: PAGE_SIZE }),
      placeholderData: keepPreviousData,
    })),
    combine: (results) => {
      const first = results[0];
      const items = results.flatMap((r) => r.data?.items ?? []);
      return {
        items,
        total: first?.data?.total,
        isPending: first ? first.data === undefined && first.isPending : true,
        isError: results.some((r) => r.isError && r.data === undefined),
        isLoadingMore: results.length > 1 && results.some((r, i) => i > 0 && r.data === undefined && r.isPending),
        isStale: results.some((r) => r.isPlaceholderData),
        refetch: () => {
          for (const r of results) void r.refetch();
        },
      };
    },
  });
}

export function useFacets(search: CatalogSearch) {
  const repo = useRepo();
  const filters = pickFilters(search);
  return useQuery({
    queryKey: queryKeys.facets(filters),
    queryFn: () => repo.facets(filters),
    placeholderData: keepPreviousData,
  });
}

/** Машина по id — общий для страницы и loader маршрута (данные грузятся параллельно с чанком страницы). */
export function carQueryOptions(repo: CarsRepository, id: string) {
  return queryOptions({ queryKey: queryKeys.car(id), queryFn: () => repo.byId(id) });
}

export function useCar(id: string) {
  const repo = useRepo();
  return useQuery(carQueryOptions(repo, id));
}

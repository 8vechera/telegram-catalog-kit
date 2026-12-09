import { keepPreviousData, queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { indexDistricts, type DistrictIndex, type Listing } from '../data/listing';
import type { ListingsRepository, Reference } from '../data/repo';
import { DEFAULT_SORT, PAGE_SIZE, type ListingFilters } from '../filters.config';
import { useRepo } from './repo-context';
import { pickFilters, type CatalogSearch } from './search';

export const queryKeys = {
  info: ['repo', 'info'] as const,
  reference: ['repo', 'reference'] as const,
  page: (filters: ListingFilters, sort: string, page: number) => ['listings', 'page', filters, sort, page] as const,
  facets: (filters: ListingFilters) => ['listings', 'facets', filters] as const,
  prices: (filters: ListingFilters) => ['listings', 'prices', filters] as const,
  map: (filters: ListingFilters) => ['listings', 'map', filters] as const,
  listing: (id: string) => ['listings', 'one', id] as const,
};

export function useRepoInfo() {
  const repo = useRepo();
  return useQuery({ queryKey: queryKeys.info, queryFn: () => repo.info(), staleTime: Infinity });
}

/** Справочник районов (по sort_order) и курс USD→GEL. */
export function referenceQueryOptions(repo: ListingsRepository) {
  return queryOptions({ queryKey: queryKeys.reference, queryFn: () => repo.reference(), staleTime: Infinity });
}

export interface ReferenceData extends Reference {
  index: DistrictIndex;
}

/** Справочник + индекс районов по slug; пока грузится — пустой (подписи районов = slug, цены — только USD). */
export function useReference(): ReferenceData {
  const repo = useRepo();
  const { data } = useQuery(referenceQueryOptions(repo));
  return useMemo(() => {
    const districts = data?.districts ?? [];
    return { districts, fx: data?.fx ?? null, index: indexDistricts(districts) };
  }, [data]);
}

export interface CatalogData {
  items: Listing[];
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
 * Страницы 1..N из URL — отдельными запросами (каждая кэшируется: «Показать ещё» грузит только новую, ссылка с page=3 —
 * три). Фасеты — отдельным запросом.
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
      return {
        items: results.flatMap((r) => r.data?.items ?? []),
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

/** Цены (USD) квартир, прошедших все фильтры, КРОМЕ цены, — гистограмма и границы ползунка цены. */
export function usePriceSample(search: CatalogSearch, enabled: boolean) {
  const repo = useRepo();
  const { price: _price, ...rest } = pickFilters(search);
  return useQuery({
    queryKey: queryKeys.prices(rest),
    queryFn: async () => {
      const { items } = await repo.search(rest, 'price_asc', { offset: 0, limit: 100_000 });
      return items.map((l) => l.price_usd);
    },
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Все квартиры под фильтрами (без страниц) — метки карты. Источник в памяти: это фильтр массива, не запрос в сеть. */
export function useMapListings(search: CatalogSearch) {
  const repo = useRepo();
  const filters = pickFilters(search);
  return useQuery({
    queryKey: queryKeys.map(filters),
    queryFn: async () => (await repo.search(filters, DEFAULT_SORT, { offset: 0, limit: 100_000 })).items,
    placeholderData: keepPreviousData,
  });
}

/** Квартира по id — общий для страницы и loader маршрута (данные грузятся параллельно с чанком страницы). */
export function listingQueryOptions(repo: ListingsRepository, id: string) {
  return queryOptions({ queryKey: queryKeys.listing(id), queryFn: () => repo.byId(id) });
}

export function useListing(id: string) {
  const repo = useRepo();
  return useQuery(listingQueryOptions(repo, id));
}

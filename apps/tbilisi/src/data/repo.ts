/**
 * Доступ к объявлениям. Интерфейс — ядро (`CatalogRepository`: info / search / byId / facets / photoUrl) + `reference()`:
 * справочник районов и курс USD→GEL (нужны подписям и ценам). Источники:
 *   - local    — dev: `/__import/listings.json` и фото из `_import/` (только `vite serve`, в сборку не попадает);
 *   - fixtures — выдуманные квартиры (в git), production-сборка демо и e2e;
 *   - supabase — все опубликованные объявления одним заходом (PostgREST), фильтры — в браузере (supabase.ts).
 */
import {
  createLazyRepo,
  createMemoryRepo,
  type CatalogRepository,
  type PhotoSize,
  type RepoInfo as CoreRepoInfo,
} from '@catalog-kit/core/data';
import { listingFilters, listingSorts, type ListingFilters, type SortId } from '../filters.config';
import type { Listing } from './listing';
import type { DistrictRow, FxRate } from './schema';
import { readSupabaseEnv, SUPABASE_ENV } from './supabase-config';

export type { PhotoSize } from '@catalog-kit/core/data';
export type DataSource = 'local' | 'fixtures' | 'supabase';
export type RepoInfo = CoreRepoInfo<DataSource>;

/** Справочник к объявлениям: районы (по sort_order) и курс (null — курса нет, показываем только USD). */
export interface Reference {
  districts: DistrictRow[];
  fx: FxRate | null;
}

export type ListingsRepository = CatalogRepository<Listing, ListingFilters, SortId, DataSource> & {
  reference(): Promise<Reference>;
};

export interface LoadedSource {
  repo: CatalogRepository<Listing, ListingFilters, SortId, DataSource>;
  reference: Reference;
}

export interface MemorySourceOptions {
  source: DataSource;
  demo: boolean;
  invalid?: number;
  generatedAt?: string | null;
  photoUrl: (src: string, size: PhotoSize) => string;
}

/** Объявления в памяти (движок ядра) с фильтрами и сортировками каталога + справочник. */
export function createMemorySource(
  listings: readonly Listing[],
  reference: Reference,
  options: MemorySourceOptions,
): LoadedSource {
  const repo = createMemoryRepo(listings, {
    ...options,
    filters: listingFilters,
    sorts: listingSorts,
    getId: (l) => String(l.id),
  });
  return { repo, reference };
}

/**
 * Источник грузится при первом обращении (и объявления, и справочник — одним заходом). Ошибка не запоминается:
 * «Повторить» грузит заново.
 */
export function createLazySource(load: () => Promise<LoadedSource>): ListingsRepository {
  let pending: Promise<LoadedSource> | null = null;
  const get = (): Promise<LoadedSource> => {
    pending ??= load().catch((err: unknown) => {
      pending = null;
      throw err;
    });
    return pending;
  };
  const repo = createLazyRepo(async () => (await get()).repo);
  return { ...repo, reference: async () => (await get()).reference };
}

async function loadFixtures(): Promise<LoadedSource> {
  const { createFixtureSource } = await import('./fixtures');
  return createFixtureSource();
}

/**
 * Выгрузка _import доступна только в dev: в production-сборке выражение — константа false, ветка и чанк
 * local-json вырезаются, `/__import` в dist нет.
 */
const LOCAL_ALLOWED = import.meta.env.DEV;

/**
 * Источник по VITE_DATA_SOURCE:
 *   dev: `local` (по умолчанию) → listings.json из _import, если его нет — фикстуры; `fixtures` → сразу фикстуры (e2e);
 *   `supabase` (любой режим) → Supabase, нужны VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY;
 *   production без `supabase`: фикстуры (демо).
 */
export function createRepo(): ListingsRepository {
  const requested = import.meta.env.VITE_DATA_SOURCE;
  let repo: ListingsRepository;
  if (requested === 'supabase') {
    const target = readSupabaseEnv(import.meta.env);
    repo = createLazySource(async () => {
      if (!target) throw new Error(`Supabase: не заданы ${SUPABASE_ENV.url} / ${SUPABASE_ENV.key}`);
      const { loadSupabaseSource } = await import('./supabase');
      return loadSupabaseSource(target);
    });
  } else if (LOCAL_ALLOWED && requested !== 'fixtures') {
    repo = createLazySource(async () => {
      const { loadLocalSource } = await import('./local-json');
      const local = await loadLocalSource();
      if (local) return local;
      console.info('[data] _import/listings.json не найден — показываю демо-данные (фикстуры)');
      return loadFixtures();
    });
  } else {
    repo = createLazySource(loadFixtures);
  }
  // начинаем грузить сразу, а не после первого рендера; ошибку покажет запрос страницы (у него «Повторить»)
  repo.info().catch(() => undefined);
  return repo;
}

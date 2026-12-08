/**
 * Репозиторий каталога: один интерфейс для любых источников (выдуманные записи, локальная выгрузка, Supabase).
 * Схема «все опубликованные записи одним заходом, фильтры — в браузере» (FoxCars, Тбилиси): записи лежат в памяти,
 * фильтры, честные фасеты и сортировки считает движок ядра (createMemoryCatalog) — при ~1000 записей это быстрее
 * запроса к базе на каждый клик. Когда записей станет > ~3000 — перенести фильтры в RPC за этим же интерфейсом.
 */
import { createMemoryCatalog } from '../catalog/engine';
import type {
  AnyFilterState,
  Facets,
  FilterDef,
  FilterState,
  PageRequest,
  SearchResult,
  SortDef,
} from '../catalog/types';

/** Размер кадра: 400 — карточки, 1080 — страница записи и галерея (WebP, см. publicPhotoUrl). */
export type PhotoSize = 400 | 1080;

export interface RepoInfo<Source extends string = string> {
  /** Откуда записи: `fixtures`, `local`, `supabase`… (решает приложение). */
  source: Source;
  /** Показываем бейдж «демо-данные». */
  demo: boolean;
  count: number;
  /** Сколько записей отброшено при проверке схемой. */
  invalid: number;
  generatedAt: string | null;
}

/**
 * Доступ к записям каталога. `F` — состояние фильтров (FilterState конфига), `S` — id сортировок,
 * `Source` — названия источников приложения.
 */
export interface CatalogRepository<T, F = AnyFilterState, S extends string = string, Source extends string = string> {
  info(): Promise<RepoInfo<Source>>;
  search(filters: F, sort: S, page: PageRequest): Promise<SearchResult<T>>;
  byId(id: string): Promise<T | null>;
  /** Честные фасеты: по каждому полю — с учётом всех остальных фильтров, кроме него самого. */
  facets(filters: F): Promise<Facets>;
  /** URL кадра по его `src` и размеру. */
  photoUrl(src: string, size: PhotoSize): string;
  /** URL видео; null — видео в этом источнике нет. */
  videoUrl(file: string): string | null;
}

export interface MemoryRepoOptions<
  T,
  C extends readonly FilterDef<T>[],
  SD extends readonly SortDef<T>[],
  Source extends string,
> {
  /** Конфиг фильтров (`defineFilters<T>()([...])`) — из него же тип состояния фильтров. */
  filters: C;
  /** Сортировки (`defineSorts<T>()([...])`) — из них же тип id сортировки. */
  sorts: SD;
  getId: (item: T) => string;
  source: Source;
  demo: boolean;
  invalid?: number;
  generatedAt?: string | null;
  photoUrl: (src: string, size: PhotoSize) => string;
  /** Нет — видео в источнике нет (videoUrl → null). */
  videoUrl?: (file: string) => string | null;
}

/** Репозиторий поверх массива в памяти (движок фильтров ядра). Типы фильтров и сортировок — из конфига. */
export function createMemoryRepo<
  T,
  const C extends readonly FilterDef<T>[],
  const SD extends readonly SortDef<T>[],
  Source extends string,
>(
  items: readonly T[],
  options: MemoryRepoOptions<T, C, SD, Source>,
): CatalogRepository<T, FilterState<C>, SD[number]['id'], Source> {
  const catalog = createMemoryCatalog(items, { filters: options.filters, sorts: options.sorts, getId: options.getId });
  const info: RepoInfo<Source> = {
    source: options.source,
    demo: options.demo,
    count: items.length,
    invalid: options.invalid ?? 0,
    generatedAt: options.generatedAt ?? null,
  };
  const videoUrl = options.videoUrl ?? (() => null);
  return {
    info: () => Promise.resolve(info),
    search: (filters, sort, page) => Promise.resolve(catalog.search(filters as AnyFilterState, sort, page)),
    byId: (id) => Promise.resolve(catalog.byId(id)),
    facets: (filters) => Promise.resolve(catalog.facets(filters as AnyFilterState)),
    photoUrl: options.photoUrl,
    videoUrl,
  };
}

/**
 * Обёртка: источник выбирается и грузится асинхронно при первом обращении (dev: есть ли выгрузка; прод: Supabase).
 * Ошибка загрузки не запоминается — следующее обращение («Повторить») грузит заново.
 */
export function createLazyRepo<T, F, S extends string, Source extends string>(
  load: () => Promise<CatalogRepository<T, F, S, Source>>,
): CatalogRepository<T, F, S, Source> {
  let inner: CatalogRepository<T, F, S, Source> | null = null;
  let pending: Promise<CatalogRepository<T, F, S, Source>> | null = null;
  const get = (): Promise<CatalogRepository<T, F, S, Source>> => {
    if (inner) return Promise.resolve(inner);
    pending ??= load().then(
      (r) => {
        inner = r;
        return r;
      },
      (err: unknown) => {
        pending = null; // дать «Повторить» шанс
        throw err;
      },
    );
    return pending;
  };
  return {
    info: async () => (await get()).info(),
    search: async (f, s, p) => (await get()).search(f, s, p),
    byId: async (id) => (await get()).byId(id),
    facets: async (f) => (await get()).facets(f),
    // URL нужны только для уже загруженных записей → inner к этому моменту есть
    photoUrl: (src, size) => inner?.photoUrl(src, size) ?? '',
    videoUrl: (file) => inner?.videoUrl(file) ?? null,
  };
}

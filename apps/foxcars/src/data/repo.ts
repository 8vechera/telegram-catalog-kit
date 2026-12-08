/**
 * Доступ к машинам. Интерфейс один (ядро: `@catalog-kit/core/data`), реализации меняются:
 *   - local-json — dev: `/__import/cars.json` (выгрузка FoxCars, только `vite serve`);
 *   - fixtures   — выдуманные машины (в git), production-сборка демо;
 *   - supabase   — P2: все опубликованные лоты из Supabase одним заходом, фильтры — в браузере (supabase.ts).
 */
import {
  createLazyRepo,
  createMemoryRepo as createCoreMemoryRepo,
  type CatalogRepository,
  type PhotoSize,
  type RepoInfo as CoreRepoInfo,
} from '@catalog-kit/core/data';
import { carFilters, carSorts, type CarFilters, type SortId } from '../filters.config';
import type { Car } from './schema';

export type { PhotoSize } from '@catalog-kit/core/data';
export type DataSource = 'local' | 'fixtures' | 'supabase';

/** Сведения об источнике (ядро): source, demo (бейдж «демо-данные»), count, invalid, generatedAt. */
export type RepoInfo = CoreRepoInfo<DataSource>;

/**
 * Доступ к машинам (интерфейс ядра: info / search / byId / facets / photoUrl / videoUrl). Фото — `src` из
 * Car.media.photos[i].src, размер 400 (карточки) или 1080 (страница); видео — по Car.media.video.file.
 */
export type CarsRepository = CatalogRepository<Car, CarFilters, SortId, DataSource>;

export interface MemoryRepoOptions {
  source: DataSource;
  demo: boolean;
  invalid?: number;
  generatedAt?: string | null;
  photoUrl: (src: string, size: PhotoSize) => string;
  videoUrl: (file: string) => string | null;
}

/** Репозиторий поверх массива в памяти (движок фильтров ядра) с фильтрами и сортировками FoxCars. */
export function createMemoryRepo(cars: readonly Car[], options: MemoryRepoOptions): CarsRepository {
  return createCoreMemoryRepo(cars, { ...options, filters: carFilters, sorts: carSorts, getId: (c) => c.id });
}

async function loadFixturesRepo(): Promise<CarsRepository> {
  const { createFixtureCars, fixturePhotoUrl } = await import('./fixtures');
  return createMemoryRepo(createFixtureCars(), {
    source: 'fixtures',
    demo: true,
    photoUrl: fixturePhotoUrl,
    videoUrl: () => null,
  });
}

/** Режим сборки `build:local` (см. vite.config.ts): production-бандл на выгрузке _import. */
const LOCAL_DATA_MODE = 'localdata';

/**
 * Выгрузка _import доступна только в dev и в сборке `build:local`. В обычной сборке выражение —
 * константа false (MODE = 'production'), ветка и чанк local-json вырезаются, `/__import` в dist нет.
 */
const LOCAL_ALLOWED = import.meta.env.DEV || import.meta.env.MODE === LOCAL_DATA_MODE;

/**
 * Источник по VITE_DATA_SOURCE:
 *   dev / build:local: `local` (по умолчанию) → cars.json из _import, если его нет — фикстуры + бейдж;
 *        `fixtures` → сразу фикстуры (e2e-тесты);
 *   `supabase` (любой режим) → Supabase, нужны VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY;
 *   production без `supabase`: фикстуры (демо).
 */
export function createRepo(): CarsRepository {
  const requested = import.meta.env.VITE_DATA_SOURCE;
  const sbUrl = import.meta.env.VITE_SUPABASE_URL;
  const sbKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  let repo: CarsRepository;
  if (requested === 'supabase') {
    repo = createLazyRepo(async () => {
      if (!sbUrl || !sbKey) throw new Error('Supabase: не заданы VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY');
      const { loadSupabaseRepo } = await import('./supabase');
      return loadSupabaseRepo(sbUrl.replace(/\/+$/, ''), sbKey);
    });
  } else if (LOCAL_ALLOWED && requested !== 'fixtures') {
    repo = createLazyRepo(async () => {
      const { loadLocalRepo } = await import('./local-json');
      const local = await loadLocalRepo();
      if (local) return local;
      console.info('[data] _import/cars.json не найден — показываю демо-данные (фикстуры)');
      return loadFixturesRepo();
    });
  } else {
    repo = createLazyRepo(loadFixturesRepo);
  }
  // начинаем грузить источник сразу, а не после первого рендера (короче путь до первого экрана);
  // ошибку покажет запрос страницы (у него «Повторить»), здесь её глушим
  repo.info().catch(() => undefined);
  return repo;
}

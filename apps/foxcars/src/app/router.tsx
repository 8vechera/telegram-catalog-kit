/**
 * Маршруты — в коде (без генератора). История — hash (`#/car/fc-1`): GitHub Pages не умеет
 * перенаправлять пути на index.html. Формат search — короткий (см. core/catalog/url.ts).
 */
import { parseFlatSearch, stringifyFlatSearch } from '@catalog-kit/core';
import type { QueryClient } from '@tanstack/react-query';
import {
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
  Outlet,
} from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { CarsRepository } from '../data/repo';
import { CarPageSkeleton } from '../features/car/CarPageSkeleton';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { carQueryOptions } from './queries';
import { validateCatalogSearch } from './search';

export interface RouterContext {
  queryClient: QueryClient;
  repo: CarsRepository;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold">{t('app.notFoundTitle')}</h1>
      <Link to="/" className="mt-5 inline-flex h-11 items-center rounded-xl bg-brand px-5 font-semibold text-on-brand">
        {t('app.toCatalog')}
      </Link>
    </div>
  );
}

function RouteError({ reset }: { reset: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold">{t('core.errorTitle')}</h1>
      <p className="mt-1 text-sm text-hint">{t('core.errorText')}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 inline-flex h-11 items-center rounded-xl bg-brand px-5 font-semibold text-on-brand"
      >
        {t('core.retry')}
      </button>
    </div>
  );
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
});

const catalogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: validateCatalogSearch,
  component: CatalogPage,
});

function CarPending() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-6xl lg:px-6 lg:pt-4">
      <CarPageSkeleton label={t('car.loading')} />
    </div>
  );
}

/* Страница машины — отдельный чанк: первый экран каталога его не грузит; при наведении/касании
   карточки (defaultPreload: 'intent') чанк подтягивается заранее. */
const carRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/car/$id',
  component: lazyRouteComponent(() => import('../features/car/CarPage'), 'CarPage'),
  pendingComponent: CarPending,
  // данные машины — параллельно с загрузкой чанка (и заранее при наведении на карточку);
  // не ждём: скелетон и ошибки показывает сама страница
  loader: ({ context, params }) => {
    context.queryClient.query(carQueryOptions(context.repo, params.id)).catch(() => undefined);
  },
});

const routeTree = rootRoute.addChildren([catalogRoute, carRoute]);

export function createAppRouter(queryClient: QueryClient, repo: CarsRepository) {
  return createRouter({
    routeTree,
    history: createHashHistory(),
    context: { queryClient, repo },
    parseSearch: parseFlatSearch,
    stringifySearch: stringifyFlatSearch,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultErrorComponent: RouteError,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}

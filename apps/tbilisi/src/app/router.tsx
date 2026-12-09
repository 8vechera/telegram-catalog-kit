/**
 * Маршруты — в коде (без генератора). История — hash (`#/listing/123`): GitHub Pages не умеет перенаправлять пути на
 * index.html. Формат search — короткий (core/catalog/url.ts).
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
import { BUTTON_PRIMARY } from '../components/ui';
import type { ListingsRepository } from '../data/repo';
import { CatalogPage } from '../features/catalog/CatalogPage';
import { ListingPageSkeleton } from '../features/listing/ListingPageSkeleton';
import { listingQueryOptions, referenceQueryOptions } from './queries';
import { validateCatalogSearch } from './search';

export interface RouterContext {
  queryClient: QueryClient;
  repo: ListingsRepository;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold">{t('app.notFoundTitle')}</h1>
      <Link to="/" className={`mt-5 inline-flex h-12 items-center rounded-btn px-5 ${BUTTON_PRIMARY}`}>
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
      <button type="button" onClick={reset} className={`mt-5 inline-flex h-12 items-center rounded-btn px-5 ${BUTTON_PRIMARY}`}>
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

function ListingPending() {
  const { t } = useTranslation();
  return <ListingPageSkeleton label={t('detail.loading')} />;
}

/* Страница квартиры — отдельный чанк: первый экран каталога его не грузит; при наведении/касании карточки
   (defaultPreload: 'intent') чанк подтягивается заранее. */
const listingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/listing/$id',
  component: lazyRouteComponent(() => import('../features/listing/ListingPage'), 'ListingPage'),
  pendingComponent: ListingPending,
  // данные квартиры и справочник — параллельно с загрузкой чанка; не ждём: скелетон и ошибки показывает страница
  loader: ({ context, params }) => {
    context.queryClient.query(listingQueryOptions(context.repo, params.id)).catch(() => undefined);
    context.queryClient.query(referenceQueryOptions(context.repo)).catch(() => undefined);
  },
});

const routeTree = rootRoute.addChildren([catalogRoute, listingRoute]);

export function createAppRouter(queryClient: QueryClient, repo: ListingsRepository) {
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

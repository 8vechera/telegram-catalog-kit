import {
  countActive,
  withFilter,
  withoutFilters,
  withoutValue,
  type FilterValue,
} from '@catalog-kit/core';
import {
  ActiveChips,
  EmptyState,
  FilterPanel,
  FilterSheet,
  ProductGrid,
  SearchInput,
  SortSelect,
  useMediaQuery,
} from '@catalog-kit/core/react';
import { getRouteApi } from '@tanstack/react-router';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCatalog, useFacets } from '../../app/queries';
import type { CatalogSearch } from '../../app/search';
import { AppHeader, HEADER_OFFSET } from '../../components/AppHeader';
import { CarCard, CarCardSkeleton } from '../../components/CarCard';
import { DemoBadge } from '../../components/DemoBadge';
import { BUTTON_PRIMARY } from '../../components/ui';
import { carFilters, carSorts, DEFAULT_SORT } from '../../filters.config';

const route = getRouteApi('/');

/** Сколько первых карточек грузить сразу (первый экран телефона — 4); остальные — у края экрана. */
const EAGER_CARDS = 4;
/** Сколько из них — с высоким приоритетом (кандидаты в LCP). */
const PRIORITY_CARDS = 2;

export function CatalogPage() {
  const { t } = useTranslation();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [sheetOpen, setSheetOpen] = useState(false);

  const catalog = useCatalog(search);
  const facets = useFacets(search);
  const total = catalog.total ?? facets.data?.total;
  const activeCount = countActive(carFilters, search);

  /* Каждое изменение фильтра — новый шаг истории («назад» возвращает прежние фильтры).
     Страница сбрасывается; прокрутку не трогаем (на мобиле открыт лист фильтров). */
  const update = (next: (prev: CatalogSearch) => CatalogSearch, replace = false) => {
    void navigate({
      to: '/',
      search: (prev) => ({ ...next(prev), page: undefined }),
      replace,
      resetScroll: false,
    });
  };
  const setFilter = (id: string, value: FilterValue | undefined) => {
    update((prev) => withFilter(carFilters, prev, id, value));
  };
  const removeChip = (id: string, value?: string) => {
    update((prev) =>
      value === undefined ? withFilter(carFilters, prev, id, undefined) : withoutValue(carFilters, prev, id, value),
    );
  };
  const resetAll = () => {
    update((prev) => withoutFilters(carFilters, prev));
  };
  const setQuery = (q: string) => {
    // поиск по мере ввода не засоряет историю
    update((prev) => ({ ...prev, q: q || undefined }), true);
  };
  const setSort = (id: string) => {
    const sort = carSorts.find((s) => s.id === id)?.id;
    update((prev) => ({ ...prev, sort: sort === DEFAULT_SORT ? undefined : sort }));
  };
  const showMore = () => {
    void navigate({
      to: '/',
      search: { ...search, page: (search.page ?? 1) + 1 },
      replace: true,
      resetScroll: false,
    });
  };

  const sortOptions = carSorts.map((s) => ({ id: s.id, label: t(s.label) }));
  const hasMore = total !== undefined && catalog.items.length < total;

  const panel = (
    <FilterPanel defs={carFilters} state={search} facets={facets.data} onChange={setFilter} exclude={['q']} />
  );

  return (
    <div className="min-h-dvh">
      {/* закреплено сверху — только логотип по центру (решено на ревью 02.12) */}
      <AppHeader />

      <div className="mx-auto max-w-[1440px] px-3 pb-10 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-x-6 lg:px-6">
        {/* поиск — первым, над фильтрами и всем остальным (уезжает при прокрутке) */}
        <div className="pt-3 lg:col-span-2 lg:pt-4">
          <SearchInput
            className="w-full lg:max-w-xl"
            value={search.q ?? ''}
            onCommit={setQuery}
            label={t('catalog.searchLabel')}
            placeholder={t('catalog.searchPlaceholder')}
          />
        </div>

        {isDesktop && (
          <aside
            className={`sticky ${HEADER_OFFSET} max-h-[calc(100dvh-57px)] self-start overflow-y-auto overscroll-contain py-2 pr-2 [scrollbar-width:thin]`}
          >
            <h2 className="sr-only">{t('catalog.filters')}</h2>
            {panel}
          </aside>
        )}

        <main className="min-w-0 pt-2 lg:pt-3">
          <h1 className="sr-only">{t('catalog.pageTitle')}</h1>
          {/* телефон: под поиском — «Фильтры» и сортировка, «Найдено» — строкой ниже; десктоп: фильтры в колонке слева */}
          <div className="mb-2 flex items-center gap-2">
            {!isDesktop && (
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(true);
                }}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-field px-3 text-[15px] font-medium ring-1 ring-line ring-inset"
                aria-label={activeCount > 0 ? t('catalog.filtersCount', { count: activeCount }) : t('catalog.filters')}
              >
                <SlidersHorizontal size={18} aria-hidden="true" />
                {t('catalog.filters')}
                {activeCount > 0 && (
                  <span className="inline-flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-on-brand">
                    {activeCount}
                  </span>
                )}
              </button>
            )}
            {isDesktop && (
              <p className="min-w-0 flex-1 truncate text-sm text-hint" aria-live="polite">
                {total !== undefined ? t('catalog.found', { count: total }) : t('app.loadingData')}
              </p>
            )}
            {isDesktop && <DemoBadge />}
            <SortSelect
              className={isDesktop ? 'w-56 shrink-0' : 'min-w-0 flex-1'}
              value={search.sort ?? DEFAULT_SORT}
              options={sortOptions}
              onChange={setSort}
              label={t('catalog.sortLabel')}
            />
          </div>
          {!isDesktop && (
            <div className="mb-2 flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-sm text-hint" aria-live="polite">
                {total !== undefined ? t('catalog.found', { count: total }) : t('app.loadingData')}
              </p>
              <DemoBadge />
            </div>
          )}

          <ActiveChips
            className="mb-3"
            defs={carFilters}
            state={search}
            onRemove={removeChip}
            onReset={resetAll}
          />

          <div className={catalog.isStale ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <ProductGrid
              items={catalog.items}
              getKey={(c) => c.id}
              renderItem={(car, i) => <CarCard car={car} eager={i < EAGER_CARDS} priority={i < PRIORITY_CARDS} />}
              status={catalog.isError ? 'error' : catalog.isPending ? 'pending' : 'success'}
              loadingMore={catalog.isLoadingMore}
              skeleton={<CarCardSkeleton />}
              onRetry={catalog.refetch}
              empty={
                <EmptyState
                  action={
                    activeCount > 0 || search.q ? (
                      <button
                        type="button"
                        onClick={resetAll}
                        className="inline-flex h-11 items-center rounded-xl bg-brand px-5 font-semibold text-on-brand"
                      >
                        {t('catalog.resetFilters')}
                      </button>
                    ) : undefined
                  }
                />
              }
            />
          </div>

          {hasMore && !catalog.isPending && (
            <div className="mt-5 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={showMore}
                disabled={catalog.isLoadingMore}
                className="inline-flex h-12 w-full max-w-sm items-center justify-center rounded-xl bg-field px-6 font-semibold ring-1 ring-line ring-inset hover:bg-field-strong disabled:opacity-60"
              >
                {t('catalog.showMore')}
              </button>
              <p className="text-xs text-hint">
                {t('catalog.shownOf', { shown: catalog.items.length, total })}
              </p>
            </div>
          )}
        </main>
      </div>

      {!isDesktop && (
        <FilterSheet
          open={sheetOpen}
          onClose={() => {
            setSheetOpen(false);
          }}
          title={t('catalog.filters')}
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetAll}
                disabled={activeCount === 0}
                className="h-12 shrink-0 rounded-xl px-4 font-medium text-link disabled:text-hint disabled:opacity-60"
              >
                {t('core.resetAll')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  window.scrollTo({ top: 0 });
                }}
                className={`h-12 flex-1 rounded-xl px-4 ${BUTTON_PRIMARY}`}
              >
                {total === 0 ? t('catalog.showNothing') : t('catalog.show', { count: total ?? 0 })}
              </button>
            </div>
          }
        >
          {panel}
        </FilterSheet>
      )}
    </div>
  );
}

import { withFilter, withoutFilters, type FilterValue } from '@catalog-kit/core';
import { BottomSheet, EmptyState, ProductGrid, SearchInput } from '@catalog-kit/core/react';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCatalog, useFacets, usePriceSample, useReference } from '../../app/queries';
import type { CatalogSearch } from '../../app/search';
import { AppHeader } from '../../components/AppHeader';
import { DemoBadge } from '../../components/DemoBadge';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { ListingCard, ListingCardSkeleton } from '../../components/ListingCard';
import { BUTTON_GHOST, BUTTON_PRIMARY } from '../../components/ui';
import { DEFAULT_SORT, listingFilters, type SortId } from '../../filters.config';
import type { AreaRanges } from '../map/geo';
import { activeFilterCount, hasArea, withArea, withoutArea } from './area';
import { AreaChip } from './AreaChip';
import { useCurrencyPreference } from './currency';
import { FiltersButton } from './FiltersButton';
import { FiltersPanel, type FilterSection } from './FiltersPanel';
import { MapView } from './MapView';
import { QuickChips } from './QuickChips';
import { SortControl } from './SortControl';
import { ViewToggle } from './ViewToggle';

const route = getRouteApi('/');

/** Сколько первых карточек грузить сразу (первый экран телефона — 2); остальные — у края экрана. */
const EAGER_CARDS = 3;
const PRIORITY_CARDS = 1;
const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5';

/**
 * Каталог (макет A1 / B1): заголовок и язык, поиск + кнопка фильтров со счётчиком, быстрые чипы, «N квартир» и
 * сортировка, карточки, внизу — «Список / Карта». Вид «Карта» (A2 / B2) — MapView на весь экран под шапкой; лист
 * фильтров общий. Фильтры (и «Эта область»), сортировка, страница и вид — в URL.
 */
export function CatalogPage() {
  const { t } = useTranslation();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const reference = useReference();
  const [currency, setCurrency] = useCurrencyPreference(reference.fx !== null);
  const [sheet, setSheet] = useState<{ open: boolean; focus: FilterSection | null; tick: number }>({
    open: false,
    focus: null,
    tick: 0,
  });

  const catalog = useCatalog(search);
  const facets = useFacets(search);
  const prices = usePriceSample(search, sheet.open || sheet.tick > 0);
  const total = catalog.total ?? facets.data?.total;
  // поиск в счётчик не входит: у него своё поле; «Эта область» (широта + долгота) — один фильтр
  const activeCount = activeFilterCount(search);
  const view = search.view === 'map' ? 'map' : 'list';

  useEffect(() => {
    document.title = t('app.docTitle');
  }, [t]);

  /* Каждое изменение фильтра — новый шаг истории («назад» возвращает прежние фильтры). Страница сбрасывается;
     прокрутку не трогаем (открыт лист фильтров). */
  const update = (next: (prev: CatalogSearch) => CatalogSearch, replace = false) => {
    void navigate({
      to: '/',
      search: (prev) => ({ ...next(prev), page: undefined }),
      replace,
      resetScroll: false,
    });
  };
  const setFilter = (id: string, value: FilterValue | undefined) => {
    update((prev) => withFilter(listingFilters, prev, id, value));
  };
  const resetAll = () => {
    update((prev) => withoutFilters(listingFilters, prev));
  };
  const setQuery = (q: string) => {
    // поиск по мере ввода не засоряет историю
    update((prev) => ({ ...prev, q: q || undefined }), true);
  };
  const setSort = (sort: SortId) => {
    update((prev) => ({ ...prev, sort: sort === DEFAULT_SORT ? undefined : sort }));
  };
  const setArea = (area: AreaRanges | null) => {
    update((prev) => (area ? withArea(prev, area) : withoutArea(prev)));
  };
  const setView = (v: 'list' | 'map') => {
    void navigate({ to: '/', search: (prev) => ({ ...prev, view: v === 'map' ? 'map' : undefined }) });
  };
  const showMore = () => {
    void navigate({
      to: '/',
      search: { ...search, page: (search.page ?? 1) + 1 },
      replace: true,
      resetScroll: false,
    });
  };
  const openSheet = (focus: FilterSection | null) => {
    setSheet((s) => ({ open: true, focus, tick: s.tick + 1 }));
  };
  const closeSheet = () => {
    setSheet((s) => ({ ...s, open: false }));
  };

  const hasMore = total !== undefined && catalog.items.length < total;

  const filtersSheet = (
    <BottomSheet
      open={sheet.open}
      onClose={closeSheet}
      title={t('catalog.filters')}
      className="rounded-t-3xl! bg-sheet! dark:rounded-t-[18px]! lg:m-auto lg:max-w-lg lg:rounded-3xl!"
      footer={
        <div className="flex gap-3">
          <button
            type="button"
            onClick={resetAll}
            disabled={activeCount === 0}
            className={`h-[52px] shrink-0 rounded-btn px-5 disabled:opacity-50 ${BUTTON_GHOST}`}
          >
            {t('core.resetAll')}
          </button>
          <button
            type="button"
            onClick={() => {
              closeSheet();
              if (view === 'list') window.scrollTo({ top: 0 });
            }}
            className={`h-[52px] min-w-0 flex-1 truncate rounded-btn px-4 ${BUTTON_PRIMARY}`}
            data-testid="filters-show"
          >
            {total === 0 ? t('catalog.showNothing') : t('catalog.show', { count: total ?? 0 })}
          </button>
        </div>
      }
    >
      <FiltersPanel
        search={search}
        facets={facets.data}
        prices={prices.data ?? []}
        reference={reference}
        currency={currency}
        onCurrencyChange={setCurrency}
        onChange={setFilter}
        focus={sheet.focus}
        focusTick={sheet.tick}
      />
    </BottomSheet>
  );

  if (view === 'map') {
    return (
      <div className="flex h-dvh flex-col overflow-hidden">
        <AppHeader />
        <h1 className="sr-only">{t('catalog.title')}</h1>
        <MapView
          search={search}
          reference={reference}
          currency={currency}
          filterCount={activeCount}
          onOpenFilters={openSheet}
          onArea={setArea}
          onView={setView}
        />
        {filtersSheet}
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <AppHeader />

      <div className="mx-auto max-w-6xl px-4 pb-40 lg:px-6">
        <div className="flex items-center justify-between gap-3 pt-2 lg:pt-4">
          <h1 className="min-w-0 truncate text-[26px] leading-8 font-bold tracking-[-0.02em] dark:text-2xl dark:font-semibold">
            {t('catalog.title')}
          </h1>
          <LanguageSwitch />
        </div>

        <div className="mt-3.5 flex gap-2">
          <SearchInput
            className="search-field min-w-0 flex-1 lg:max-w-xl"
            value={search.q ?? ''}
            onCommit={setQuery}
            label={t('catalog.searchLabel')}
            placeholder={t('catalog.searchPlaceholder')}
          />
          <FiltersButton
            count={activeCount}
            onClick={() => {
              openSheet(null);
            }}
          />
        </div>

        <QuickChips search={search} reference={reference} currency={currency} onOpen={openSheet} />
        {hasArea(search) && (
          <div className="mt-2.5 flex">
            <AreaChip
              onClear={() => {
                setArea(null);
              }}
            />
          </div>
        )}

        <main className="min-w-0">
          <div className="mt-3 flex h-10 items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-[15px] font-semibold" aria-live="polite" data-testid="found-count">
              <span className="truncate">
                {total !== undefined ? t('catalog.found', { count: total }) : t('app.loadingData')}
              </span>
              <DemoBadge />
            </p>
            <SortControl value={search.sort ?? DEFAULT_SORT} onChange={setSort} />
          </div>

          <div className={`mt-2 ${catalog.isStale ? 'opacity-60 transition-opacity' : 'transition-opacity'}`}>
            <ProductGrid
              className={GRID}
              items={catalog.items}
              getKey={(l) => String(l.id)}
              renderItem={(listing, i) => (
                <ListingCard listing={listing} eager={i < EAGER_CARDS} priority={i < PRIORITY_CARDS} />
              )}
              status={catalog.isError ? 'error' : catalog.isPending ? 'pending' : 'success'}
              loadingMore={catalog.isLoadingMore}
              skeleton={<ListingCardSkeleton />}
              skeletonCount={3}
              onRetry={catalog.refetch}
              empty={
                <EmptyState
                  action={
                    activeCount > 0 || search.q ? (
                      <button type="button" onClick={resetAll} className={`h-12 rounded-btn px-5 ${BUTTON_PRIMARY}`}>
                        {t('catalog.resetFilters')}
                      </button>
                    ) : undefined
                  }
                />
              }
            />
          </div>

          {hasMore && !catalog.isPending && (
            <div className="mt-6 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={showMore}
                disabled={catalog.isLoadingMore}
                className={`h-12 w-full max-w-sm rounded-btn px-6 disabled:opacity-60 ${BUTTON_GHOST}`}
              >
                {t('catalog.showMore')}
              </button>
              <p className="text-xs text-hint">{t('catalog.shownOf', { shown: catalog.items.length, total })}</p>
            </div>
          )}
        </main>
      </div>

      <ViewToggle view={view} onChange={setView} />

      {filtersSheet}
    </div>
  );
}

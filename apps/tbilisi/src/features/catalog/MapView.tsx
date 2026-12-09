/**
 * Вид «Карта» (макет A2 / B2) — ОСНОВНОЙ чанк: всё вокруг карты видно сразу, пока грузится ленивый чанк с MapLibre
 * (features/map/CatalogMap.tsx). Сверху — чипы «Район / Цена / Спальни» и «Фильтры»; под ними — «Искать в этой
 * области» (после сдвига карты рукой) или чип «Эта область ×» (фильтр задан). Снизу — «Список / Карта» и карточка
 * выбранной квартиры (неразделимый кластер — карточки листаются вбок).
 *
 * Память на время вкладки: камера и выбор. Вернулись со страницы квартиры — карта там же, где была (если фильтры,
 * кроме области, те же; иначе камера — на квартиры под новыми фильтрами).
 */
import { useDisableVerticalSwipes } from '@catalog-kit/core/react';
import { MapIcon, RotateCw } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMapListings, type ReferenceData } from '../../app/queries';
import { pickFilters, type CatalogSearch } from '../../app/search';
import { useScheme } from '../../app/use-scheme';
import { ChunkBoundary } from '../../components/ChunkBoundary';
import { BUTTON_PRIMARY } from '../../components/ui';
import { districtName, type Listing } from '../../data/listing';
import { formatAmount, roomsText, toGel, type Currency } from '../../format';
import { useLang } from '../../i18n/use-lang';
import type { MapCamera, MapLabels } from '../map/CatalogMap';
import { areaFromBox, type AreaRanges, type GeoBox } from '../map/geo';
import { areaBox, withoutArea } from './area';
import { AreaChip } from './AreaChip';
import { FiltersButton } from './FiltersButton';
import type { FilterSection } from './FiltersPanel';
import { MapListingCard } from './MapListingCard';
import { QuickChips } from './QuickChips';
import { ViewToggle } from './ViewToggle';

const CatalogMap = lazy(() => import('../map/CatalogMap'));

const EMPTY: readonly Listing[] = [];

/** Камера и выбор при уходе с карты; `key` — фильтры без области (поменялись — не восстанавливаем). */
let memory: { key: string; camera: MapCamera | null; selection: number[] } | null = null;

interface MapViewProps {
  search: CatalogSearch;
  reference: ReferenceData;
  currency: Currency;
  /** Включённых фильтров (бейдж на кнопке «Фильтры»). */
  filterCount: number;
  onOpenFilters: (section: FilterSection | null) => void;
  /** «Искать в этой области» (прямоугольник для URL) / null — снять фильтр. */
  onArea: (area: AreaRanges | null) => void;
  onView: (view: 'list' | 'map') => void;
}

export function MapView({ search, reference, currency, filterCount, onOpenFilters, onArea, onView }: MapViewProps) {
  const { t } = useTranslation();
  const { lang, locale } = useLang();
  const scheme = useScheme();
  const query = useMapListings(search);
  const listings = query.data ?? EMPTY;

  // ключи фильтров: без области — подгонка камеры и память; со всеми — «Искать в этой области» после сдвига
  const fitKey = JSON.stringify(pickFilters(withoutArea(search)));
  const searchKey = JSON.stringify(pickFilters(search));
  const area = areaBox(search);

  const [restored] = useState(() => (memory?.key === fitKey ? memory : null));
  const [picked, setPicked] = useState<number[]>(() => restored?.selection ?? []);
  const [moved, setMoved] = useState<{ box: GeoBox; key: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const camera = useRef<MapCamera | null>(restored?.camera ?? null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // карта тянется пальцем во все стороны — вертикальный свайп Telegram не должен сворачивать Mini App
  useDisableVerticalSwipes(true);

  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings]);
  // выбор, которого нет под нынешними фильтрами, не показываем (сам выбор помним — вернётся с фильтром)
  const selection = useMemo(() => picked.filter((id) => byId.has(id)), [picked, byId]);
  const cards = selection.map((id) => byId.get(id)).filter((l): l is Listing => l !== undefined);

  // память — при уходе с карты (на страницу квартиры или в список)
  const latest = useRef({ fitKey, picked });
  useEffect(() => {
    latest.current = { fitKey, picked };
  });
  useEffect(
    () => () => {
      memory = { key: latest.current.fitKey, camera: camera.current, selection: latest.current.picked };
    },
    [],
  );

  // подпись источников карты (MapLibre, справа внизу) — над нижней панелью, а не под ней
  useEffect(() => {
    const wrap = wrapRef.current;
    const bottom = bottomRef.current;
    if (!wrap || !bottom) return;
    const observer = new ResizeObserver(() => {
      wrap.style.setProperty('--map-bottom-inset', `${String(bottom.offsetHeight)}px`);
    });
    observer.observe(bottom);
    return () => {
      observer.disconnect();
    };
  }, []);

  const labels = useMemo<MapLabels>(() => {
    const money = (usd: number) => {
      const gel = currency === 'GEL' ? toGel(usd, reference.fx) : null;
      return gel === null ? formatAmount(usd, 'USD', locale) : formatAmount(gel, 'GEL', locale);
    };
    const approx = (l: Listing) => l.location_precision === 'approximate';
    return {
      title: t('map.title'),
      attribution: t('map.attribution'),
      pinText: (l) => `${approx(l) ? '≈ ' : ''}${money(l.price_usd)}`,
      pinLabel: (l) =>
        t(approx(l) ? 'map.pinApprox' : 'map.pin', {
          price: money(l.price_usd),
          rooms: roomsText(t, l.bedrooms),
          district: districtName(l.district, reference.index, lang),
        }),
      clusterLabel: (count, same) => t(same ? 'map.clusterSame' : 'map.cluster', { count }),
    };
  }, [t, currency, reference, lang, locale]);

  // сдвиг рукой при тех же фильтрах (после «Искать в этой области» ключ другой — кнопка прячется сама)
  const movedBox = moved !== null && moved.key === searchKey ? moved.box : null;

  const errorPanel = (
    <div
      role="alert"
      className="absolute inset-0 flex flex-col items-center justify-center bg-page px-8 text-center"
      data-testid="map-error"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-accent-soft text-brand-ink">
        <MapIcon size={28} aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-lg font-bold">{t('map.errorTitle')}</h2>
      <p className="mt-1 max-w-xs text-sm text-hint">{t('map.errorText')}</p>
      <button
        type="button"
        onClick={() => {
          onView('list');
        }}
        className={`mt-5 h-12 rounded-btn px-5 ${BUTTON_PRIMARY}`}
      >
        {t('catalog.backToList')}
      </button>
    </div>
  );
  const loading = (
    <div className="catalog-map absolute inset-0 flex items-center justify-center" data-testid="map-loading">
      <p className="text-sm text-hint">{t('map.loading')}</p>
    </div>
  );
  const broken = failed || (query.isError && query.data === undefined);

  return (
    <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden" data-testid="map-view">
      {broken ? (
        errorPanel
      ) : query.data === undefined ? (
        loading
      ) : (
        // чанк карты не загрузился (нет сети) — тот же запасной экран, что и при ошибке самой карты
        <ChunkBoundary fallback={errorPanel}>
          <Suspense fallback={loading}>
            <CatalogMap
              listings={listings}
              selection={selection}
              scheme={scheme}
              lang={lang}
              area={area}
              fitKey={fitKey}
              camera={restored?.camera ?? null}
              labels={labels}
              onSelect={setPicked}
              onUserMove={(box) => {
                setMoved({ box, key: searchKey });
              }}
              onCamera={(c) => {
                camera.current = c;
              }}
              onError={() => {
                setFailed(true);
              }}
            />
          </Suspense>
        </ChunkBoundary>
      )}

      {/* сверху: чипы + «Фильтры»; под ними — «Искать в этой области» или «Эта область ×» */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-4 pt-3 lg:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2.5">
          <div className="pointer-events-auto flex w-full gap-2">
            <QuickChips
              className="min-w-0 flex-1"
              floating
              search={search}
              reference={reference}
              currency={currency}
              onOpen={onOpenFilters}
            />
            <FiltersButton
              size="map"
              count={filterCount}
              onClick={() => {
                onOpenFilters(null);
              }}
            />
          </div>
          {!broken &&
            (movedBox ? (
              <button
                type="button"
                onClick={() => {
                  onArea(areaFromBox(movedBox));
                  setMoved(null);
                }}
                className="pointer-events-auto flex h-10 items-center gap-2 rounded-[20px] bg-surface pr-4 pl-3.5 text-sm font-semibold whitespace-nowrap text-brand-ink shadow-float dark:rounded-xl dark:border dark:border-line-2"
                data-testid="search-area"
              >
                <RotateCw size={16} strokeWidth={2.4} aria-hidden="true" />
                {t('map.searchArea')}
              </button>
            ) : (
              area !== null && (
                <AreaChip
                  floating
                  onClear={() => {
                    onArea(null);
                  }}
                />
              )
            ))}
        </div>
      </div>

      {/* снизу: «Список / Карта»; под ним — карточка выбранной квартиры */}
      <div
        ref={bottomRef}
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 px-4 ${
          cards.length > 0 ? 'pb-[calc(12px+var(--safe-bottom))]' : 'pb-[calc(24px+var(--safe-bottom))]'
        }`}
      >
        <div className="mx-auto flex max-w-[430px] flex-col gap-3.5 lg:max-w-md">
          <div className="relative flex justify-center">
            <ViewToggle view="map" onChange={onView} floating={false} />
          </div>
          {cards.length > 0 && (
            <div
              role="group"
              aria-label={t('map.selected')}
              className={`pointer-events-auto ${
                cards.length > 1 ? '-mx-4 -my-3 flex snap-x snap-mandatory gap-2 overflow-x-auto scroll-px-4 px-4 py-3 [scrollbar-width:none]' : ''
              }`}
            >
              {cards.map((l) => (
                <div key={l.id} className={cards.length > 1 ? 'w-[calc(100%-32px)] shrink-0 snap-start' : undefined}>
                  <MapListingCard
                    listing={l}
                    onClose={() => {
                      setPicked([]);
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

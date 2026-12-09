/**
 * Карта каталога (вид «Карта», макет A2 / B2) — ЛЕНИВЫЙ чанк вместе с MapLibre: грузится, только когда открыт вид
 * «Карта». Внутри: подложка OpenFreeMap (тема и язык подписей — map-style.ts), круги «примерных» адресов (layers.ts),
 * метки-цены и кластеры — HTML-кнопки (markers.ts + createPortal). Всё вокруг карты (чипы, «Искать в этой области»,
 * карточка квартиры) — в основном чанке (features/catalog/MapView.tsx): его видно сразу, пока грузится этот.
 *
 * Камера: при открытии — сохранённая (вернулись со страницы квартиры), иначе область из URL, иначе все квартиры под
 * фильтрами, иначе центр Тбилиси. Фильтры поменялись — подгоняем заново, но НЕ при заданной области (её выбрал
 * человек). «Искать в этой области» — только после сдвига / зума рукой: о нём сообщает onUserMove.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Lang } from '../../data/constants';
import type { Listing } from '../../data/listing';
import { boxOfPoints, FIT_MAX_ZOOM, MAP_MAX_ZOOM, TBILISI_CENTER, TBILISI_ZOOM, type GeoBox } from './geo';
import { approxFeatures, ensureApproxLayers, setApproxData } from './layers';
import { MAP_ATTRIBUTION, MAP_STYLE_URL, tuneStyle, type MapScheme } from './map-style';
import { MapLibreMap } from './maplibre';
import { MarkerLayer, type MarkerEntry } from './markers';

export interface MapCamera {
  center: [number, number];
  zoom: number;
}

/** Тексты из основного чанка (язык, валюта, формат цены): карта сама словарь не читает. */
export interface MapLabels {
  title: string;
  attribution: string;
  /** Текст метки: «$1 200», «≈ $500» (примерный адрес), «₾3 108» (выбраны лари). */
  pinText: (l: Listing) => string;
  pinLabel: (l: Listing) => string;
  /** `same` — кластер не разделить (одна точка / предельный зум): по нажатию — список. */
  clusterLabel: (count: number, same: boolean) => string;
}

export interface CatalogMapProps {
  listings: readonly Listing[];
  /** Выбранные квартиры: одна (метка) или список из неразделимого кластера. */
  selection: readonly number[];
  scheme: MapScheme;
  lang: Lang;
  /** Фильтр «Эта область» из URL: при открытии камера — на неё; пока задан, камеру по фильтрам не подгоняем. */
  area: GeoBox | null;
  /** Ключ фильтров (без области): сменился — подогнать камеру под квартиры. */
  fitKey: string;
  /** Положение, сохранённое при уходе со страницы (null — подгонять). */
  camera: MapCamera | null;
  labels: MapLabels;
  onSelect: (ids: number[]) => void;
  /** Пользователь сдвинул / приблизил карту (рукой, колесом, клавишами, нажатием на кластер) — видимый прямоугольник. */
  onUserMove: (box: GeoBox) => void;
  onCamera: (camera: MapCamera) => void;
  /** Нет WebGL 2 / стиль не загрузился — показать запасной экран. */
  onError: () => void;
}

/**
 * Отступы подгонки камеры: сверху — чипы и «Искать в этой области», снизу — «Список / Карта»; по бокам — полметки
 * цены (~40 px) с запасом, иначе крайние метки режет край экрана.
 */
function fitPadding(el: HTMLElement) {
  const w = el.clientWidth;
  const h = el.clientHeight;
  const side = Math.min(64, w * 0.15);
  return { top: Math.min(132, h * 0.3), bottom: Math.min(96, h * 0.2), left: side, right: side };
}

type Bounds = [[number, number], [number, number]];

function toBounds(box: GeoBox): Bounds {
  return [
    [box.west, box.south],
    [box.east, box.north],
  ];
}

/** Подогнать камеру под квартиры (нет квартир — центр Тбилиси). */
function fitListings(map: MapLibreMap, listings: readonly Listing[], animate: boolean): void {
  const box = boxOfPoints(listings);
  const duration = animate ? 600 : 0;
  if (!box) {
    map.easeTo({ center: [TBILISI_CENTER.lng, TBILISI_CENTER.lat], zoom: TBILISI_ZOOM, duration });
    return;
  }
  map.fitBounds(toBounds(box), { padding: fitPadding(map.getContainer()), maxZoom: FIT_MAX_ZOOM, duration });
}

/**
 * Метку, которую накроет нижняя панель (карточка 128 + «Список / Карта» 48 + отступы и подпись источников ≈ 270 px)
 * или чипы сверху, чуть сдвинуть в видимую часть.
 */
function revealPoint(map: MapLibreMap, lng: number, lat: number): void {
  const h = map.getContainer().clientHeight;
  const { y } = map.project([lng, lat]);
  const top = Math.min(140, h * 0.3);
  const bottom = Math.max(top, h - 270);
  const target = Math.min(Math.max(y, top), bottom);
  if (Math.abs(target - y) > 1) map.panBy([0, y - target], { duration: 300 });
}

export default function CatalogMap(props: CatalogMapProps) {
  const { listings, selection, scheme, lang, area, fitKey, labels } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const layerRef = useRef<MarkerLayer | null>(null);
  const latest = useRef(props);
  const [entries, setEntries] = useState<MarkerEntry[]>([]);
  // только для первого кадра: камера, стиль; дальше их ведут эффекты ниже
  const [init] = useState(() => ({ camera: props.camera, area, listings, scheme, lang, title: labels.title, attribution: labels.attribution }));
  const style = useRef({ scheme: init.scheme, lang: init.lang });
  const fitted = useRef(fitKey);

  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings]);

  useEffect(() => {
    latest.current = props;
  });

  // создание карты — один раз
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const padding = fitPadding(container);
    const pointsBox = boxOfPoints(init.listings);
    const view = init.camera
      ? { center: init.camera.center, zoom: init.camera.zoom }
      : init.area
        ? { bounds: toBounds(init.area) }
        : pointsBox
          ? { bounds: toBounds(pointsBox), fitBoundsOptions: { padding, maxZoom: FIT_MAX_ZOOM } }
          : { center: [TBILISI_CENTER.lng, TBILISI_CENTER.lat] as [number, number], zoom: TBILISI_ZOOM };

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: MAP_STYLE_URL[init.scheme],
        transformStyle: (_prev, next) => tuneStyle(next, style.current.scheme, style.current.lang),
        ...view,
        minZoom: 9,
        maxZoom: MAP_MAX_ZOOM,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        renderWorldCopies: false,
        attributionControl: { compact: true, customAttribution: MAP_ATTRIBUTION },
        locale: { 'Map.Title': init.title, 'AttributionControl.ToggleAttribution': init.attribution },
      });
    } catch {
      latest.current.onError(); // нет WebGL 2
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    mapRef.current = map;

    const layer = new MarkerLayer(map, setEntries);
    layerRef.current = layer;

    let styleLoaded = false;
    map.on('style.load', () => {
      styleLoaded = true;
      ensureApproxLayers(map, style.current.scheme);
      const { listings: ls, selection: sel } = latest.current;
      setApproxData(map, approxFeatures(ls, new Set(sel)));
    });
    map.on('error', () => {
      if (!styleLoaded) latest.current.onError(); // сам стиль не пришёл; ошибки отдельных тайлов после — не повод
    });

    // сдвиг рукой / колесом / клавишами (у события есть originalEvent) или нажатием на кластер (userAction)
    let userMove = false;
    map.on('movestart', (e) => {
      if (e.originalEvent || (e as unknown as { userAction?: boolean }).userAction) userMove = true;
    });
    map.on('moveend', () => {
      layer.update();
      const c = map.getCenter();
      latest.current.onCamera({ center: [c.lng, c.lat], zoom: map.getZoom() });
      if (userMove) {
        userMove = false;
        const b = map.getBounds();
        latest.current.onUserMove({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
      }
    });
    map.on('resize', () => {
      layer.update();
    });
    // нажатие на пустое место карты — снять выбор (нажатие на метку — её кнопка)
    map.on('click', (e) => {
      const target = e.originalEvent.target;
      if (target instanceof Element && target.closest('.maplibregl-marker')) return;
      if (latest.current.selection.length > 0) latest.current.onSelect([]);
    });

    return () => {
      layer.destroy();
      layerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, [init]);

  // данные: метки и круги
  useEffect(() => {
    layerRef.current?.setData(listings, selection);
    const map = mapRef.current;
    if (map) setApproxData(map, approxFeatures(listings, new Set(selection)));
  }, [listings, selection]);

  // тема / язык подписей → другой стиль (свои слои вернёт style.load)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || (style.current.scheme === scheme && style.current.lang === lang)) return;
    style.current = { scheme, lang };
    map.setStyle(MAP_STYLE_URL[scheme], { diff: false });
  }, [scheme, lang]);

  // фильтры поменялись → камера на новые квартиры (кроме заданной области)
  useEffect(() => {
    if (fitted.current === fitKey) return;
    fitted.current = fitKey;
    const map = mapRef.current;
    if (!map || area) return;
    fitListings(map, listings, true);
  }, [fitKey, area, listings]);

  const onMarker = (entry: MarkerEntry) => {
    const map = mapRef.current;
    if (!map) return;
    const members = entry.ids.map((id) => byId.get(id)).filter((l): l is Listing => l !== undefined);
    const box = boxOfPoints(members);
    if (!box) return;
    if (entry.ids.length > 1 && entry.splittable) {
      // приблизить до распада кластера (eventData → movestart: это действие пользователя)
      map.fitBounds(toBounds(box), { padding: fitPadding(map.getContainer()), maxZoom: MAP_MAX_ZOOM }, { userAction: true });
      return;
    }
    latest.current.onSelect([...entry.ids]);
    revealPoint(map, (box.west + box.east) / 2, (box.south + box.north) / 2);
  };

  // контейнер карты — внутри обёртки: стили MapLibre (.maplibregl-map { position: relative }) не в слое Tailwind и
  // перебили бы absolute на нём самом — карта получила бы высоту 0
  return (
    <div className="catalog-map absolute inset-0">
      <div ref={containerRef} className="size-full" data-testid="map-canvas">
        {entries.map((entry) => {
          const single = entry.ids.length === 1 ? byId.get(entry.ids[0] ?? -1) : undefined;
          const button =
            entry.ids.length === 1 ? (
              single && (
                <button
                  type="button"
                  className={`map-pin${single.location_precision === 'approximate' ? ' is-approx' : ''}${entry.selected ? ' is-on' : ''}`}
                  aria-label={labels.pinLabel(single)}
                  aria-pressed={entry.selected}
                  onClick={() => {
                    onMarker(entry);
                  }}
                  data-testid="map-pin"
                  data-id={single.id}
                >
                  {labels.pinText(single)}
                </button>
              )
            ) : (
              <button
                type="button"
                className={`map-cluster${entry.selected ? ' is-on' : ''}`}
                aria-label={labels.clusterLabel(entry.ids.length, !entry.splittable)}
                aria-pressed={entry.selected}
                onClick={() => {
                  onMarker(entry);
                }}
                data-testid="map-cluster"
                data-count={entry.ids.length}
              >
                {entry.ids.length}
              </button>
            );
          return createPortal(button, entry.el, entry.key);
        })}
      </div>
    </div>
  );
}

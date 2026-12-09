/**
 * Маленькая карта на странице квартиры (макет A4: полоса 100 px под адресом) — ЛЕНИВЫЙ чанк с MapLibre: грузится,
 * когда блок «Расположение» подошёл к экрану (features/listing/ListingMiniMap.tsx). Неподвижная (interactive: false):
 * точный адрес — точка акцентом, примерный — круг радиуса location_radius_m, как на большой карте.
 */
import { useEffect, useRef } from 'react';
import type { Lang } from '../../data/constants';
import type { Listing } from '../../data/listing';
import { circleBox } from './geo';
import { approxFeatures, ensureApproxLayers, setApproxData } from './layers';
import { MAP_ATTRIBUTION, MAP_STYLE_URL, tuneStyle, type MapScheme } from './map-style';
import { MapLibreMap, Marker } from './maplibre';

/** Точный адрес: улица и соседние дома. */
const EXACT_ZOOM = 15;

export interface MiniMapProps {
  listing: Pick<Listing, 'id' | 'lat' | 'lng' | 'location_precision' | 'location_radius_m'>;
  scheme: MapScheme;
  lang: Lang;
  /** Подпись карты для экранного диктора: «Карта: ул. Кикодзе, 10, Мтацминда». */
  label: string;
  attributionLabel: string;
  /** Нет WebGL 2 / стиль не загрузился — блок карты прячется. */
  onError: () => void;
}

export default function MiniMap(props: MiniMapProps) {
  const { listing, scheme, lang } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latest = useRef(props);
  const style = useRef({ scheme, lang });
  const { id, lat, lng, location_precision: precision, location_radius_m: radius } = listing;

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const center: [number, number] = [lng, lat];
    const approx = precision === 'approximate' && radius !== null;
    const box = approx ? circleBox({ lng, lat }, radius) : null;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: MAP_STYLE_URL[style.current.scheme],
        transformStyle: (_prev, next) => tuneStyle(next, style.current.scheme, style.current.lang),
        ...(box
          ? {
              bounds: [
                [box.west, box.south],
                [box.east, box.north],
              ] as [[number, number], [number, number]],
              fitBoundsOptions: { padding: 10 },
            }
          : { center, zoom: EXACT_ZOOM }),
        interactive: false,
        renderWorldCopies: false,
        attributionControl: { compact: true, customAttribution: MAP_ATTRIBUTION },
        locale: {
          'Map.Title': latest.current.label,
          'AttributionControl.ToggleAttribution': latest.current.attributionLabel,
        },
      });
    } catch {
      latest.current.onError(); // нет WebGL 2
      return;
    }
    mapRef.current = map;

    let styleLoaded = false;
    map.on('style.load', () => {
      styleLoaded = true;
      if (!approx) return;
      ensureApproxLayers(map, style.current.scheme);
      setApproxData(map, approxFeatures([latest.current.listing], new Set([id])));
    });
    map.on('error', () => {
      if (!styleLoaded) latest.current.onError();
    });
    // подпись источников — свёрнутой кнопкой «i»: карта неподвижна, сама (по сдвигу) она не свернётся
    map.once('load', () => {
      const attrib = container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact');
      attrib?.classList.remove('maplibregl-compact-show');
      attrib?.removeAttribute('open');
    });

    let marker: Marker | null = null;
    if (!approx) {
      const el = document.createElement('div');
      el.className = 'map-dot';
      marker = new Marker({ element: el, anchor: 'center' }).setLngLat(center).addTo(map);
    }

    return () => {
      marker?.remove();
      mapRef.current = null;
      map.remove();
    };
  }, [id, lat, lng, precision, radius]);

  // тема / язык подписей → другой стиль (круг вернёт style.load)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || (style.current.scheme === scheme && style.current.lang === lang)) return;
    style.current = { scheme, lang };
    map.setStyle(MAP_STYLE_URL[scheme], { diff: false });
  }, [scheme, lang]);

  // обёртка — как у большой карты: .maplibregl-map { position: relative } перебил бы absolute на самом контейнере
  return (
    <div className="catalog-map absolute inset-0">
      <div ref={containerRef} className="size-full" data-testid="mini-map" />
    </div>
  );
}

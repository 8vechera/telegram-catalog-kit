/**
 * Круги «примерного» адреса (location_precision = 'approximate'): полигон радиусом location_radius_m — заливка акцентом
 * и пунктирная граница, как в макете. Слой GL (а не HTML): радиус в метрах сам масштабируется с зумом. После смены
 * стиля (тема) MapLibre выкидывает свои слои — ensureApproxLayers зовётся на каждом `style.load`.
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import type { Listing } from '../../data/listing';
import { circleRing } from './geo';
import { ACCENT, APPROX_FILL, type MapScheme } from './map-style';
import type { GeoJSONSource, MapLibreMap } from './maplibre';

const SOURCE = 'tb-approx';
const FILL = 'tb-approx-fill';
const LINE = 'tb-approx-line';

type ApproxListing = Pick<Listing, 'id' | 'lat' | 'lng' | 'location_precision' | 'location_radius_m'>;

/** Полигоны кругов для «примерных» квартир; `sel` — выбранные (заливка плотнее). */
export function approxFeatures(
  listings: readonly ApproxListing[],
  selected: ReadonlySet<number>,
): FeatureCollection<Polygon, { id: number; sel: boolean }> {
  const features: Feature<Polygon, { id: number; sel: boolean }>[] = [];
  for (const l of listings) {
    if (l.location_precision !== 'approximate' || l.location_radius_m === null) continue;
    features.push({
      type: 'Feature',
      properties: { id: l.id, sel: selected.has(l.id) },
      geometry: { type: 'Polygon', coordinates: [circleRing({ lng: l.lng, lat: l.lat }, l.location_radius_m)] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Первый слой подписей стиля: круги — под ним, названия улиц остаются читаемыми. */
function firstSymbolLayer(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
}

/** Источник и два слоя кругов (если ещё нет). Звать после загрузки стиля. */
export function ensureApproxLayers(map: MapLibreMap, scheme: MapScheme): void {
  if (!map.getSource(SOURCE)) {
    map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  }
  const before = firstSymbolLayer(map);
  const fill = APPROX_FILL[scheme];
  if (!map.getLayer(FILL)) {
    map.addLayer(
      {
        id: FILL,
        type: 'fill',
        source: SOURCE,
        paint: { 'fill-color': ACCENT, 'fill-opacity': ['case', ['get', 'sel'], fill + 0.12, fill] },
      },
      before,
    );
  }
  if (!map.getLayer(LINE)) {
    map.addLayer(
      {
        id: LINE,
        type: 'line',
        source: SOURCE,
        paint: { 'line-color': ACCENT, 'line-width': 1.5, 'line-opacity': 0.85, 'line-dasharray': [3, 2] },
      },
      before,
    );
  }
}

/** Обновить круги (стиль ещё не загружен — пропуск: style.load возьмёт данные сам). */
export function setApproxData(map: MapLibreMap, data: FeatureCollection): void {
  const source = map.getSource<GeoJSONSource>(SOURCE);
  source?.setData(data).catch(() => undefined); // карта уже закрыта — не важно
}

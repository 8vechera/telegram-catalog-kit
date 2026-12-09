/**
 * География карты без MapLibre (чистые функции): прямоугольники, «эта область» для URL, круг «примерного» адреса.
 * Модуль лёгкий — его берёт и основной чанк (чип «Эта область»), и ленивый чанк карты.
 */

export interface LngLat {
  lng: number;
  lat: number;
}

/** Прямоугольник в градусах (west/east — долгота, south/north — широта). */
export interface GeoBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Центр Тбилиси (площадь Свободы) — если показывать нечего. */
export const TBILISI_CENTER: LngLat = { lng: 44.8271, lat: 41.7151 };
export const TBILISI_ZOOM = 11.5;

/** Ближе этого первая подгонка карты не приближает (одна квартира — не весь экран одним домом). */
export const FIT_MAX_ZOOM = 15;
/** Предел приближения карты (тайлы OpenFreeMap — до 14, дальше растягиваются; 18 — ещё читаемо). */
export const MAP_MAX_ZOOM = 18;

const DECIMALS = 1e4;

/** Прямоугольник вокруг точек; точек нет — null. */
export function boxOfPoints(points: readonly LngLat[]): GeoBox | null {
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const p of points) {
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
  }
  return { west, south, east, north };
}

export interface AreaRanges {
  lat: { min: number; max: number };
  lng: { min: number; max: number };
}

/**
 * Видимый прямоугольник карты → фильтры `lat` / `lng` для URL: 4 знака после точки (~11 м), края — НАРУЖУ (min вниз,
 * max вверх), чтобы квартира у самого края экрана не выпала из выдачи.
 */
export function areaFromBox(box: GeoBox): AreaRanges {
  const down = (v: number) => Math.round(Math.floor(v * DECIMALS)) / DECIMALS;
  const up = (v: number) => Math.round(Math.ceil(v * DECIMALS)) / DECIMALS;
  return {
    lat: { min: down(box.south), max: up(box.north) },
    lng: { min: down(box.west), max: up(box.east) },
  };
}

/** Фильтры `lat` / `lng` (обе стороны обоих) → прямоугольник; чего-то нет — null. */
export function boxFromArea(lat: { min?: number; max?: number } | null, lng: { min?: number; max?: number } | null): GeoBox | null {
  if (lat?.min === undefined || lat.max === undefined || lng?.min === undefined || lng.max === undefined) return null;
  return { west: lng.min, south: lat.min, east: lng.max, north: lat.max };
}

const EARTH_RADIUS_M = 6_371_008.8;
const DEG = 180 / Math.PI;

/**
 * Круг радиусом `radiusM` вокруг точки — замкнутое кольцо [lng, lat] для полигона GeoJSON. Плоское приближение:
 * на масштабе города (до 5 км) ошибка — доли метра.
 */
export function circleRing(center: LngLat, radiusM: number, steps = 48): [number, number][] {
  const dLat = (radiusM / EARTH_RADIUS_M) * DEG;
  const dLng = dLat / Math.cos(center.lat / DEG);
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  const first = ring[0];
  if (first) ring.push([first[0], first[1]]);
  return ring;
}

/** Расстояние между точками, метры (гаверсинус). */
export function distanceM(a: LngLat, b: LngLat): number {
  const rad = (d: number) => d / DEG;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Прямоугольник, описанный вокруг круга (подогнать маленькую карту квартиры). */
export function circleBox(center: LngLat, radiusM: number): GeoBox {
  const dLat = (radiusM / EARTH_RADIUS_M) * DEG;
  const dLng = dLat / Math.cos(center.lat / DEG);
  return { west: center.lng - dLng, south: center.lat - dLat, east: center.lng + dLng, north: center.lat + dLat };
}

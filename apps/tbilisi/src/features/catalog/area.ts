/**
 * Фильтр «Эта область» (кнопка «Искать в этой области» на карте) = два диапазона ядра, `lat` и `lng`
 * (filters.config.ts). Для человека это ОДИН фильтр: один чип «Эта область ×», единица в счётчике на кнопке фильтров.
 */
import { asRange, countActive } from '@catalog-kit/core';
import type { CatalogSearch } from '../../app/search';
import { listingFilters } from '../../filters.config';
import { boxFromArea, type AreaRanges, type GeoBox } from '../map/geo';

/** Задан ли фильтр области (хоть одна из координат). */
export function hasArea(search: CatalogSearch): boolean {
  return asRange(search.lat) !== null || asRange(search.lng) !== null;
}

/** Прямоугольник области из URL (нужны обе стороны обеих координат); иначе null. */
export function areaBox(search: CatalogSearch): GeoBox | null {
  return boxFromArea(asRange(search.lat), asRange(search.lng));
}

export function withArea(search: CatalogSearch, area: AreaRanges): CatalogSearch {
  return { ...search, lat: area.lat, lng: area.lng };
}

export function withoutArea(search: CatalogSearch): CatalogSearch {
  return { ...search, lat: undefined, lng: undefined };
}

/** Число включённых фильтров для бейджа: широта + долгота = один фильтр «Эта область». */
export function activeFilterCount(search: CatalogSearch): number {
  const both = asRange(search.lat) !== null && asRange(search.lng) !== null;
  return countActive(listingFilters, search) - (both ? 1 : 0);
}

/**
 * Декларативный конфиг фильтров и сортировок каталога квартир (движок ядра: фильтры, честные фасеты, URL).
 *
 * `id` — имя параметра в URL (`?district=saburtalo,vake&price=500-1000&beds=1,2&nofee=1&lat=41.70-41.73&lng=44.74-44.78`); `field` — поле Listing
 * (src/data/listing.ts: строка базы + производные `areas`, `beds`, `search_text`, `listed_ts`). Подписи — ключи словарей.
 * Лист фильтров рисует приложение само (features/catalog/FiltersPanel.tsx — по макету), но значения, фасеты и URL — ядро.
 * Тест-контракт: src/filters.contract.test.ts.
 */
import { defineFilters, defineSorts, type FilterState } from '@catalog-kit/core';
import type { Listing } from './data/listing';

export const listingFilters = defineFilters<Listing>()([
  { id: 'q', kind: 'text', fields: ['search_text'], label: 'filters.q' },
  // район с детьми: у объявления в `areas` и сам район, и его родитель (выбор Сабуртало включает Важа-Пшавела)
  { id: 'district', kind: 'multi', field: 'areas', label: 'filters.district' },
  // в URL — всегда доллары (договор в USD); лари — пересчёт по курсу НБГ при показе
  { id: 'price', kind: 'range', field: 'price_usd', label: 'filters.price', unit: 'units.usd' },
  { id: 'beds', kind: 'multi', field: 'beds', label: 'filters.beds' },
  { id: 'area', kind: 'range', field: 'area_m2', label: 'filters.area' },
  { id: 'floor', kind: 'range', field: 'floor', label: 'filters.floor', format: 'plain' },
  { id: 'reno', kind: 'bool', field: 'renovation', label: 'filters.renovation', match: { op: 'eq', value: 'new' } },
  { id: 'pets', kind: 'bool', field: 'pets_allowed', label: 'filters.pets', match: { op: 'eq', value: true } },
  { id: 'nofee', kind: 'bool', field: 'commission_pct', label: 'filters.noCommission', match: { op: 'eq', value: 0 } },
  // «Искать в этой области» на карте: прямоугольник карты, 4 знака после точки (~11 м). В листе фильтров полей нет —
  // только чип «Эта область ×» (features/catalog/area.ts: вдвоём считаются одним фильтром)
  { id: 'lat', kind: 'range', field: 'lat', label: 'filters.mapArea', format: 'plain' },
  { id: 'lng', kind: 'range', field: 'lng', label: 'filters.mapArea', format: 'plain' },
]);

export const listingSorts = defineSorts<Listing>()([
  { id: 'newest', field: 'listed_ts', dir: 'desc', label: 'sort.newest' },
  { id: 'price_asc', field: 'price_usd', dir: 'asc', label: 'sort.price_asc' },
  { id: 'price_desc', field: 'price_usd', dir: 'desc', label: 'sort.price_desc' },
  { id: 'area_desc', field: 'area_m2', dir: 'desc', label: 'sort.area_desc' },
]);

export type ListingFilterDef = (typeof listingFilters)[number];
export type ListingFilters = FilterState<typeof listingFilters>;
export type SortId = (typeof listingSorts)[number]['id'];
export type FilterId = ListingFilterDef['id'];

export const SORT_IDS = listingSorts.map((s) => s.id) as [SortId, ...SortId[]];
export const DEFAULT_SORT: SortId = 'newest';
export const PAGE_SIZE = 24;

/** Фильтр по id с сохранением его вида (для листа фильтров). */
export function filterDef<I extends FilterId>(id: I): Extract<ListingFilterDef, { id: I }> {
  const def = listingFilters.find((d) => d.id === id);
  if (!def) throw new Error(`фильтр ${id} не найден в конфиге`);
  return def as Extract<ListingFilterDef, { id: I }>;
}

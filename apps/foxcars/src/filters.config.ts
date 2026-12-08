/**
 * Декларативный конфиг фильтров и сортировок FoxCars.
 *
 * Ключ (`id`) — имя параметра в URL; `field` — поле Car (тот же путь станет колонкой в SQL в P2).
 * Порядок здесь = порядок в панели фильтров. Подписи — ключи словарей src/i18n (ru.ts — источник ключей, en.ts).
 * Значения повреждений в базе — по-русски, как в канале; подписи вариантов — `values.damage` (i18n/data-values.ts).
 * Тест-контракт: src/filters.contract.test.ts.
 */
import { defineFilters, defineSorts, type FilterState } from '@catalog-kit/core';
import type { Car } from './data/schema';

export const KM_PER_MILE = 1.609344;

/**
 * Повреждения под общими ярлыками (решено на ревью 01.12). Значения — дословно как пишет канал
 * (разбор: tools/fcimport/parse.py); новое значение, которого здесь нет, само попадёт в «Прочее» —
 * его стоит дописать в подходящую группу (список всех значений — _import/parse_report.md).
 */
export const DAMAGE_GROUPS = [
  {
    id: 'body',
    label: 'damageGroups.body',
    values: [
      'передняя часть',
      'задняя часть',
      'левая сторона',
      'правая сторона',
      'слева спереди',
      'справа спереди',
      'слева сзади',
      'справа сзади',
      'передняя и задняя части',
      'левая и правая стороны',
      'крыша',
      'днище',
      'по всему кузову',
      'опрокидывание',
    ],
  },
  {
    id: 'tech',
    label: 'damageGroups.tech',
    values: ['подвеска', 'двигатель', 'трансмиссия', 'электрика', 'механическая неисправность'],
  },
  {
    id: 'nature',
    label: 'damageGroups.nature',
    values: [
      'затопление',
      'затопление пресной водой',
      'град',
      'пожар в салоне',
      'наружные повреждения от пожара',
      'повреждения от непогоды',
    ],
  },
  { id: 'theft', label: 'damageGroups.theft', values: ['последствия угона', 'вандализм'] },
] as const;

export const carFilters = defineFilters<Car>()([
  { id: 'q', kind: 'text', fields: ['title', 'model', 'trim', 'vin_masked'], label: 'filters.q' },
  { id: 'make', kind: 'multi', field: 'make', label: 'filters.make', optionsSort: 'count' },
  { id: 'model', kind: 'multi', field: 'model', label: 'filters.model', dependsOn: 'make', optionsSort: 'alpha' },
  { id: 'body', kind: 'multi', field: 'body', label: 'filters.body', optionLabels: 'enums.body', optionsSort: 'count' },
  { id: 'price', kind: 'range', field: 'price_usd', label: 'filters.price', unit: 'units.usd' },
  { id: 'year', kind: 'range', field: 'year', label: 'filters.year', format: 'plain' },
  {
    id: 'mileage',
    kind: 'range',
    field: 'mileage_mi',
    label: 'filters.mileage',
    unit: 'units.mi',
    alt: { factor: KM_PER_MILE, unit: 'units.km', round: 100 },
  },
  {
    id: 'runs',
    kind: 'bool',
    field: 'run_drive',
    label: 'filters.runs',
    match: { op: 'eq', value: 'runs_drives' },
  },
  {
    id: 'upcoming',
    kind: 'bool',
    field: 'auction_date',
    label: 'filters.upcoming',
    match: { op: 'date_gte_today' },
  },
  { id: 'title_type', kind: 'multi', field: 'title_type', label: 'filters.title_type' },
  {
    id: 'damage',
    kind: 'multi',
    field: 'damage',
    label: 'filters.damage',
    groups: DAMAGE_GROUPS,
    otherGroupLabel: 'damageGroups.other',
    optionLabels: 'values.damage',
  },
  { id: 'fuel', kind: 'multi', field: 'fuel', label: 'filters.fuel', optionLabels: 'enums.fuel' },
  {
    id: 'transmission',
    kind: 'multi',
    field: 'transmission',
    label: 'filters.transmission',
    optionLabels: 'enums.transmission',
  },
  // по коду штата (в URL — state=TX), подпись — название на языке интерфейса; по алфавиту подписей
  { id: 'state', kind: 'multi', field: 'state_code', label: 'filters.state', optionLabels: 'states', optionsSort: 'alpha' },
]);

export const carSorts = defineSorts<Car>()([
  { id: 'newest', field: 'source.date', dir: 'desc', label: 'sort.newest' },
  { id: 'price_asc', field: 'price_usd', dir: 'asc', label: 'sort.price_asc' },
  { id: 'price_desc', field: 'price_usd', dir: 'desc', label: 'sort.price_desc' },
  { id: 'year_desc', field: 'year', dir: 'desc', label: 'sort.year_desc' },
  { id: 'mileage_asc', field: 'mileage_mi', dir: 'asc', label: 'sort.mileage_asc' },
  // предстоящие (≥ сегодня) — ближайшие первыми, затем прошедшие — свежие первыми
  { id: 'auction_asc', field: 'auction_date', dir: 'asc', split: 'today', label: 'sort.auction_asc' },
]);

export type CarFilterDef = (typeof carFilters)[number];
export type CarFilters = FilterState<typeof carFilters>;
export type SortId = (typeof carSorts)[number]['id'];

export const SORT_IDS = carSorts.map((s) => s.id) as [SortId, ...SortId[]];
export const DEFAULT_SORT: SortId = 'newest';
export const PAGE_SIZE = 24;

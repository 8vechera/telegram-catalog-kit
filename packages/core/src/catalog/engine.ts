/**
 * Фильтрация, честные фасеты, сортировка и страницы — в памяти, по декларативному конфигу.
 * Используется в dev (local-json), на фикстурах и как эталон для тест-контракта будущего SQL (P2).
 */
import type {
  AnyFilterState,
  BoolFilterDef,
  Facets,
  FacetValue,
  FilterContext,
  FilterDef,
  MultiFilterDef,
  PageRequest,
  RangeBounds,
  RangeValue,
  SearchResult,
  SortDef,
} from './types';
import { OTHER_GROUP } from './types';

/* ------------------------------------------------------------------------------------------------
 * Доступ к полям и нормализация
 * --------------------------------------------------------------------------------------------- */

const groupMapCache = new WeakMap<object, Map<string, string>>();

/**
 * Значение → id группы для multi-фильтра с группами (значения вне групп → OTHER_GROUP при поиске);
 * null — у фильтра групп нет.
 */
export function groupMap<T>(def: MultiFilterDef<T>): Map<string, string> | null {
  if (!def.groups) return null;
  let m = groupMapCache.get(def);
  if (!m) {
    m = new Map();
    for (const g of def.groups) for (const v of g.values) m.set(v, g.id);
    groupMapCache.set(def, m);
  }
  return m;
}

/** id группы значения (OTHER_GROUP — вне групп). */
export function groupOf(map: Map<string, string>, value: string): string {
  return map.get(value) ?? OTHER_GROUP;
}

/** Значение по пути `a.b.c`; null, если по дороге пусто. */
export function getPath(item: unknown, path: string): unknown {
  let cur: unknown = item;
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return null;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur ?? null;
}

/** Нижний регистр, ё→е, схлопнутые пробелы — для поиска. */
export function normalizeText(s: string): string {
  return s.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Значения поля для multi-фильтра: строка → [строка], массив → строки, null → []. */
export function fieldValues(item: unknown, path: string): string[] {
  const v = getPath(item, path);
  if (v === null) return [];
  if (Array.isArray(v)) {
    return v.filter((x): x is string | number | boolean => isScalar(x)).map(String);
  }
  return isScalar(v) ? [String(v)] : [];
}

function isScalar(v: unknown): v is string | number | boolean {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
}

function numberAt(item: unknown, path: string): number | null {
  const v = getPath(item, path);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Сегодня в локальной зоне пользователя, YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${String(y)}-${m}-${d}`;
}

/* ------------------------------------------------------------------------------------------------
 * Разбор значений состояния (generic-код не доверяет типам — состояние приходит из URL)
 * --------------------------------------------------------------------------------------------- */

export function asList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === 'string' && x.length > 0);
}

export function asRange(v: unknown): RangeValue | null {
  if (v === null || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const min = typeof r['min'] === 'number' && Number.isFinite(r['min']) ? r['min'] : undefined;
  const max = typeof r['max'] === 'number' && Number.isFinite(r['max']) ? r['max'] : undefined;
  if (min === undefined && max === undefined) return null;
  const out: RangeValue = {};
  if (min !== undefined) out.min = min;
  if (max !== undefined) out.max = max;
  return out;
}

export function asFlag(v: unknown): boolean {
  return v === true;
}

export function asText(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** Активен ли фильтр в состоянии. */
export function isActive<T>(def: FilterDef<T>, state: AnyFilterState): boolean {
  const v = state[def.id];
  switch (def.kind) {
    case 'text':
      return asText(v).length > 0;
    case 'multi':
      return asList(v).length > 0;
    case 'range':
      return asRange(v) !== null;
    case 'bool':
      return asFlag(v);
  }
}

/** Сколько фильтров включено (для бейджа на кнопке «Фильтры»); text не считаем. */
export function countActive<T>(defs: readonly FilterDef<T>[], state: AnyFilterState): number {
  return defs.filter((d) => d.kind !== 'text' && isActive(d, state)).length;
}

/* ------------------------------------------------------------------------------------------------
 * Предикаты
 * --------------------------------------------------------------------------------------------- */

type Predicate = (item: unknown) => boolean;

const searchTextCache = new WeakMap<object, Map<string, string>>();

function searchTextOf(item: unknown, fields: readonly string[]): string {
  const key = fields.join('|');
  if (item !== null && typeof item === 'object') {
    let perItem = searchTextCache.get(item);
    if (!perItem) {
      perItem = new Map();
      searchTextCache.set(item, perItem);
    }
    const hit = perItem.get(key);
    if (hit !== undefined) return hit;
    const text = normalizeText(fields.flatMap((f) => fieldValues(item, f)).join(' '));
    perItem.set(key, text);
    return text;
  }
  return '';
}

export function boolMatches<T>(def: BoolFilterDef<T>, item: unknown, ctx: FilterContext): boolean {
  const v = getPath(item, def.field);
  switch (def.match.op) {
    case 'eq':
      return v === def.match.value;
    case 'date_gte_today':
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && v.slice(0, 10) >= ctx.today;
  }
}

/** Предикат включённого фильтра; null — фильтр не активен. */
export function compilePredicate<T>(
  def: FilterDef<T>,
  state: AnyFilterState,
  ctx: FilterContext,
): Predicate | null {
  const raw = state[def.id];
  switch (def.kind) {
    case 'text': {
      const tokens = normalizeText(asText(raw)).split(' ').filter(Boolean);
      if (tokens.length === 0) return null;
      const fields = def.fields as readonly string[];
      return (item) => {
        const hay = searchTextOf(item, fields);
        return tokens.every((t) => hay.includes(t));
      };
    }
    case 'multi': {
      const selected = new Set(asList(raw));
      if (selected.size === 0) return null;
      return (item) => fieldValues(item, def.field).some((v) => selected.has(v));
    }
    case 'range': {
      const range = asRange(raw);
      if (!range) return null;
      const { min, max } = range;
      return (item) => {
        const n = numberAt(item, def.field);
        if (n === null) return false;
        if (min !== undefined && n < min) return false;
        if (max !== undefined && n > max) return false;
        return true;
      };
    }
    case 'bool': {
      if (!asFlag(raw)) return null;
      return (item) => boolMatches(def, item, ctx);
    }
  }
}

interface Compiled {
  index: number;
  test: Predicate;
}

function compileAll<T>(defs: readonly FilterDef<T>[], state: AnyFilterState, ctx: FilterContext): Compiled[] {
  const out: Compiled[] = [];
  defs.forEach((def, index) => {
    const test = compilePredicate(def, state, ctx);
    if (test) out.push({ index, test });
  });
  return out;
}

/** Записи, прошедшие все фильтры. */
export function filterItems<T>(
  items: readonly T[],
  defs: readonly FilterDef<T>[],
  state: AnyFilterState,
  ctx: FilterContext,
): T[] {
  const compiled = compileAll(defs, state, ctx);
  if (compiled.length === 0) return items.slice();
  return items.filter((item) => compiled.every((c) => c.test(item)));
}

/* ------------------------------------------------------------------------------------------------
 * Честные фасеты за один проход
 * --------------------------------------------------------------------------------------------- */

/**
 * Для каждой записи считаем, сколько активных фильтров она НЕ прошла:
 * - 0 → запись входит в итог и во все фасеты;
 * - ровно 1 (фильтр F) → запись входит только в фасет F (все остальные фильтры она прошла);
 * - 2 и больше → ни в один фасет.
 */
export function computeFacets<T>(
  items: readonly T[],
  defs: readonly FilterDef<T>[],
  state: AnyFilterState,
  ctx: FilterContext,
): Facets {
  const compiled = compileAll(defs, state, ctx);

  const multiCounts = new Map<number, Map<string, number>>();
  const groupCounts = new Map<number, { map: Map<string, string>; counts: Map<string, number> }>();
  const boolCounts = new Map<number, number>();
  const ranges = new Map<number, RangeBounds>();
  defs.forEach((def, i) => {
    if (def.kind === 'multi') {
      multiCounts.set(i, new Map());
      const map = groupMap(def);
      if (map) groupCounts.set(i, { map, counts: new Map() });
    }
    if (def.kind === 'bool') boolCounts.set(i, 0);
    if (def.kind === 'range') ranges.set(i, { min: null, max: null });
  });

  let total = 0;

  const addTo = (item: T, i: number): void => {
    const def = defs[i];
    if (!def) return;
    switch (def.kind) {
      case 'multi': {
        const counts = multiCounts.get(i);
        if (!counts) return;
        // значение считаем один раз на запись (в массиве повреждений возможны повторы)
        const values = new Set(fieldValues(item, def.field));
        for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
        // группа — тоже один раз на запись, даже если у неё несколько значений этой группы
        const groups = groupCounts.get(i);
        if (groups) {
          const hit = new Set<string>();
          for (const v of values) hit.add(groupOf(groups.map, v));
          for (const g of hit) groups.counts.set(g, (groups.counts.get(g) ?? 0) + 1);
        }
        return;
      }
      case 'bool': {
        if (boolMatches(def, item, ctx)) boolCounts.set(i, (boolCounts.get(i) ?? 0) + 1);
        return;
      }
      case 'range': {
        const n = numberAt(item, def.field);
        const b = ranges.get(i);
        if (n === null || !b) return;
        if (b.min === null || n < b.min) b.min = n;
        if (b.max === null || n > b.max) b.max = n;
        return;
      }
      case 'text':
        return;
    }
  };

  for (const item of items) {
    let failedIndex = -1;
    let failures = 0;
    for (const c of compiled) {
      if (!c.test(item)) {
        failures += 1;
        failedIndex = c.index;
        if (failures > 1) break;
      }
    }
    if (failures === 0) {
      total += 1;
      for (let i = 0; i < defs.length; i++) addTo(item, i);
    } else if (failures === 1) {
      addTo(item, failedIndex);
    }
  }

  const facets: Facets = { total, multi: {}, groups: {}, bool: {}, range: {} };
  defs.forEach((def, i) => {
    if (def.kind === 'multi') {
      facets.multi[def.id] = sortFacetValues(def, multiCounts.get(i) ?? new Map<string, number>());
      const groups = groupCounts.get(i);
      if (groups) facets.groups[def.id] = Object.fromEntries(groups.counts);
    } else if (def.kind === 'bool') {
      facets.bool[def.id] = boolCounts.get(i) ?? 0;
    } else if (def.kind === 'range') {
      facets.range[def.id] = ranges.get(i) ?? { min: null, max: null };
    }
  });
  return facets;
}

const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

function sortFacetValues<T>(def: MultiFilterDef<T>, counts: Map<string, number>): FacetValue[] {
  const list = [...counts].map(([value, count]) => ({ value, count }));
  if (def.optionsSort === 'alpha') {
    list.sort((a, b) => collator.compare(a.value, b.value));
  } else {
    list.sort((a, b) => b.count - a.count || collator.compare(a.value, b.value));
  }
  return list;
}

/* ------------------------------------------------------------------------------------------------
 * Сортировка и страницы
 * --------------------------------------------------------------------------------------------- */

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/**
 * Стабильная сортировка; null — всегда в конце, при равенстве — исходный порядок.
 * `split: 'today'` — сначала даты ≥ сегодня (по `dir`), затем прошедшие в обратном порядке.
 */
export function sortItems<T>(
  items: readonly T[],
  sort: SortDef<T> | undefined,
  ctx: FilterContext = { today: todayIso() },
): T[] {
  if (!sort) return items.slice();
  const sign = sort.dir === 'asc' ? 1 : -1;
  const split = sort.split === 'today';
  // 0 — предстоящие (≥ сегодня), 1 — прошедшие; без split все в группе 0
  const groupOf = (v: unknown): number => (split && typeof v === 'string' && v.slice(0, 10) < ctx.today ? 1 : 0);
  return items
    .map((item, idx) => {
      const v = getPath(item, sort.field);
      return { item, idx, v, group: groupOf(v) };
    })
    .sort((a, b) => {
      if (a.v === null && b.v === null) return a.idx - b.idx;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      if (a.group !== b.group) return a.group - b.group;
      const dirSign = a.group === 1 ? -sign : sign;
      return dirSign * compareValues(a.v, b.v) || a.idx - b.idx;
    })
    .map((x) => x.item);
}

export function paginate<T>(items: readonly T[], page: PageRequest): T[] {
  const offset = Math.max(0, Math.floor(page.offset));
  const limit = Math.max(0, Math.floor(page.limit));
  return items.slice(offset, offset + limit);
}

/* ------------------------------------------------------------------------------------------------
 * Каталог в памяти
 * --------------------------------------------------------------------------------------------- */

export interface MemoryCatalogOptions<T> {
  filters: readonly FilterDef<T>[];
  sorts: readonly SortDef<T>[];
  getId: (item: T) => string;
  /** Для тестов: зафиксировать «сегодня». */
  today?: () => string;
}

export interface MemoryCatalog<T> {
  readonly size: number;
  search(state: AnyFilterState, sortId: string | undefined, page: PageRequest): SearchResult<T>;
  facets(state: AnyFilterState): Facets;
  byId(id: string): T | null;
  all(): readonly T[];
}

export function createMemoryCatalog<T>(items: readonly T[], options: MemoryCatalogOptions<T>): MemoryCatalog<T> {
  const { filters, sorts, getId } = options;
  const today = options.today ?? (() => todayIso());
  const byId = new Map<string, T>();
  for (const item of items) byId.set(getId(item), item);

  return {
    size: items.length,
    search(state, sortId, page) {
      const ctx = { today: today() };
      const matched = filterItems(items, filters, state, ctx);
      const sort = sorts.find((s) => s.id === sortId) ?? sorts[0];
      const sorted = sortItems(matched, sort, ctx);
      return { items: paginate(sorted, page), total: matched.length };
    },
    facets(state) {
      return computeFacets(items, filters, state, { today: today() });
    },
    byId(id) {
      return byId.get(id) ?? null;
    },
    all() {
      return items;
    },
  };
}

/**
 * Состояние фильтров в URL: короткий читаемый формат вместо JSON по умолчанию у TanStack Router.
 *
 *   #/?q=camry&make=TOYOTA,LEXUS&year=2015-2020&price=-15000&runs=1&sort=price_asc&page=2
 *
 * - список  → значения через запятую (запятая внутри значения не поддерживается — в данных её нет);
 * - диапазон → `мин-макс`, любая сторона может быть пустой;
 * - флаг    → `1`;
 * - пустые значения в адрес не пишутся.
 *
 * parseFlatSearch отдаёт строки; типы и мусор разбирает Zod-схема маршрута (`.catch` → значение
 * просто пропадает, страница не падает). Схемы параметров принимают и строки из адреса, и уже
 * типизированные значения (при navigate TanStack валидирует объект, который мы передали).
 */
import { z } from 'zod/mini';
import type { FilterDef, RangeValue } from './types';

/* ------------------------------------------------------------------------------------------------
 * Строка адреса ⇄ плоский объект
 * --------------------------------------------------------------------------------------------- */

/** `?a=1&b=x,y` → `{ a: '1', b: 'x,y' }`. Битые %-последовательности пропускаем. */
export function parseFlatSearch(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  const s = search.startsWith('?') ? search.slice(1) : search;
  if (!s) return out;
  for (const part of s.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const rawKey = eq === -1 ? part : part.slice(0, eq);
    const rawValue = eq === -1 ? '' : part.slice(eq + 1);
    try {
      const key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      const value = decodeURIComponent(rawValue.replace(/\+/g, ' '));
      if (key) out[key] = value;
    } catch {
      /* битый параметр — игнорируем */
    }
  }
  return out;
}

function encodeValue(s: string): string {
  // запятую и двоеточие оставляем читаемыми — они допустимы в query
  return encodeURIComponent(s).replace(/%2C/gi, ',').replace(/%3A/gi, ':');
}

function isRangeLike(v: unknown): v is RangeValue {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && ('min' in v || 'max' in v);
}

/** Одно значение → строка для адреса; null — не писать параметр. */
export function serializeValue(v: unknown): string | null {
  if (v === undefined || v === null || v === false) return null;
  if (v === true) return '1';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  if (typeof v === 'string') return v.length > 0 ? v : null;
  if (Array.isArray(v)) {
    const parts = v.filter((x): x is string | number => typeof x === 'string' || typeof x === 'number');
    return parts.length > 0 ? parts.map(String).join(',') : null;
  }
  if (isRangeLike(v)) {
    const min = typeof v.min === 'number' && Number.isFinite(v.min) ? String(v.min) : '';
    const max = typeof v.max === 'number' && Number.isFinite(v.max) ? String(v.max) : '';
    return min || max ? `${min}-${max}` : null;
  }
  return null;
}

/** Объект → `?a=1&b=x,y` (пустая строка, если параметров нет). */
export function stringifyFlatSearch(search: Readonly<Record<string, unknown>>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(search)) {
    const s = serializeValue(value);
    if (s === null) continue;
    // значения кодируем, но запятые-разделители списка оставляем как есть
    const encoded = Array.isArray(value) ? s.split(',').map(encodeValue).join(',') : encodeValue(s);
    parts.push(`${encodeURIComponent(key)}=${encoded}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

/* ------------------------------------------------------------------------------------------------
 * Нормализация значений (строка из адреса или уже типизированное значение → значение | undefined)
 * --------------------------------------------------------------------------------------------- */

const MAX_LIST = 50;
const MAX_TEXT = 100;

/** `TOYOTA, LEXUS` или `['TOYOTA']` → `['TOYOTA','LEXUS']` (обрезка, без дублей); пустой → undefined. */
export function toList(v: unknown): string[] | undefined {
  const arr: unknown[] = typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v : [];
  const clean = arr
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.trim())
    .filter((x) => x.length > 0 && x.length <= MAX_TEXT);
  const unique = [...new Set(clean)].slice(0, MAX_LIST);
  return unique.length > 0 ? unique : undefined;
}

const RANGE_RE = /^\s*(\d+(?:\.\d+)?)?\s*-\s*(\d+(?:\.\d+)?)?\s*$/;

/** `2015-2020`, `-15000`, `5000-`, `{min,max}` → `{min?,max?}` (min ≤ max); пустой/мусор → undefined. */
export function toRange(v: unknown): RangeValue | undefined {
  let min: number | undefined;
  let max: number | undefined;
  if (typeof v === 'string') {
    const m = RANGE_RE.exec(v);
    if (!m) return undefined;
    min = m[1] !== undefined ? Number(m[1]) : undefined;
    max = m[2] !== undefined ? Number(m[2]) : undefined;
  } else if (isRangeLike(v)) {
    min = typeof v.min === 'number' && Number.isFinite(v.min) && v.min >= 0 ? v.min : undefined;
    max = typeof v.max === 'number' && Number.isFinite(v.max) && v.max >= 0 ? v.max : undefined;
  } else {
    return undefined;
  }
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  if (min === undefined && max === undefined) return undefined;
  const out: RangeValue = {};
  if (min !== undefined) out.min = min;
  if (max !== undefined) out.max = max;
  return out;
}

/** `1` / `true` / true → true; всё прочее → undefined (выключенный флаг в адрес не пишется). */
export function toFlag(v: unknown): true | undefined {
  return v === true || v === '1' || v === 'true' ? true : undefined;
}

/** Обрезанный текст до 100 символов; пустой → undefined. */
export function toText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().slice(0, MAX_TEXT);
  return t.length > 0 ? t : undefined;
}

/** Номер страницы ≥ 2 (первая — без параметра), не больше maxPage. */
export function toPage(v: unknown, maxPage = 100): number | undefined {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 2 ? Math.min(n, maxPage) : undefined;
}

/* ------------------------------------------------------------------------------------------------
 * Zod-схемы параметров для validateSearch. zod/mini — tree-shakable: в бандл попадает только то,
 * что используется (полный `zod` весит ~80 КБ). Все схемы с catch: мусор → параметр пропадает.
 * --------------------------------------------------------------------------------------------- */

/** Схема-параметр: нормализатор + catch(undefined). */
export function param<T>(normalize: (v: unknown) => T | undefined): z.ZodMiniType<T | undefined> {
  return z.catch(
    z.pipe(
      z.unknown(),
      z.transform((v) => normalize(v)),
    ),
    undefined,
  );
}

export const listParam = () => param(toList);
export const rangeParam = () => param(toRange);
export const flagParam = () => param(toFlag);
export const textParam = () => param(toText);
export const pageParam = (maxPage = 100) => param((v) => toPage(v, maxPage));

/** Одно из значений (сортировка); неизвестное → undefined. */
export function enumParam<const V extends readonly [string, ...string[]]>(values: V): z.ZodMiniType<V[number] | undefined> {
  return z.catch(z.optional(z.enum(values)), undefined);
}

/** Zod-форма параметров для всех фильтров конфига: `{ make: listParam(), year: rangeParam(), … }`. */
export function filterSearchShape<T>(defs: readonly FilterDef<T>[]): Record<string, z.ZodMiniType> {
  const shape: Record<string, z.ZodMiniType> = {};
  for (const def of defs) {
    switch (def.kind) {
      case 'text':
        shape[def.id] = textParam();
        break;
      case 'multi':
        shape[def.id] = listParam();
        break;
      case 'range':
        shape[def.id] = rangeParam();
        break;
      case 'bool':
        shape[def.id] = flagParam();
        break;
    }
  }
  return shape;
}

/** Убрать пустые ключи (undefined), чтобы объект совпадал с тем, что реально лежит в адресе. */
export function compactSearch<S extends Record<string, unknown>>(search: S): S {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(search)) if (v !== undefined) out[k] = v;
  return out as S;
}


/**
 * Zod-схемы данных Тбилиси — строго по apps/tbilisi/DATA-CONTRACT.md (P1): строка `listings` (с вложенными
 * `listing_photos`), `districts`, `fx_rates` и корень локальной выгрузки `_import/listings.json`.
 *
 * Файл самодостаточный (импортирует только zod): его читают приложение, тесты и при желании Node-скрипты.
 */
import { z } from 'zod';

// языки данных и курс для выгрузки/фикстур — в constants.ts (без zod: их читает главный чанк)
export { DATA_LANGS, LOCAL_FX_RATE, type Lang } from './constants';

/** Текст на трёх языках: у опубликованных строк все три ключа есть и строки непустые (≤ 4000). */
const i18nString = z.string().min(1).max(4000);
export const I18nTextSchema = z.object({ ru: i18nString, en: i18nString, ka: i18nString });
export type I18nText = z.infer<typeof I18nTextSchema>;

export const DEAL_TYPES = ['long_term_rent', 'daily_rent', 'sale'] as const;
export const RENOVATIONS = ['new', 'old', 'needs_repair', 'white_frame', 'black_frame', 'green_frame'] as const;
export const LOCATION_PRECISIONS = ['exact', 'approximate'] as const;

export type DealType = (typeof DEAL_TYPES)[number];
export type Renovation = (typeof RENOVATIONS)[number];
export type LocationPrecision = (typeof LOCATION_PRECISIONS)[number];

/** slug района: `saburtalo`, `vazha-pshavela`. */
const slug = z.string().regex(/^[a-z]+(-[a-z]+)*$/, 'slug: латиница в нижнем регистре через «-»');

/** Широта/долгота — всегда в пределах Грузии (CHECK в базе). */
const lat = z.number().min(41).max(43.6);
const lng = z.number().min(39.9).max(46.8);

export const PhotoSchema = z.object({
  position: z.int().min(0).max(99).describe('0 — обложка'),
  path: z.string().regex(/^\d+\/\d{2}$/, '<id>/<NN>').describe('файлы <path>-400.webp / <path>-1080.webp'),
  w: z.int().positive().describe('ширина файла -1080'),
  h: z.int().positive(),
});
export type Photo = z.infer<typeof PhotoSchema>;

/** Строка `listings` ровно в форме ответа PostgREST (select из DATA-CONTRACT.md, раздел 1). */
export const ListingRowSchema = z
  .object({
    id: z.int().positive().describe('номер объекта риелтора («№ 123», startapp=123)'),
    deal_type: z.enum(DEAL_TYPES),
    price_usd: z.int().positive().describe('long_term_rent — $ в месяц'),
    bedrooms: z.int().min(0).max(20).describe('спальни (не комнаты); 0 — студия'),
    area_m2: z.number().positive().nullable(),
    floor: z.int().min(-3).max(100).nullable(),
    floors_total: z.int().min(1).max(100).nullable(),
    district: slug,
    address: I18nTextSchema,
    lat,
    lng,
    location_precision: z.enum(LOCATION_PRECISIONS),
    location_radius_m: z.int().min(50).max(5000).nullable(),
    renovation: z.enum(RENOVATIONS).nullable(),
    new_building: z.boolean().nullable(),
    pets_allowed: z.boolean().nullable(),
    parking: z.boolean().nullable(),
    min_term_months: z.int().min(1).max(120).nullable(),
    commission_pct: z.number().min(0).max(100).nullable(),
    description: I18nTextSchema,
    listed_at: z.iso.datetime({ offset: true }).describe('ISO 8601 со смещением, как отдаёт PostgREST'),
    listing_photos: z.array(PhotoSchema),
  })
  .refine((r) => r.floor === null || r.floors_total === null || r.floor <= r.floors_total, {
    error: 'floor > floors_total',
    path: ['floor'],
  })
  .refine((r) => (r.location_precision === 'exact') === (r.location_radius_m === null), {
    error: 'location_radius_m: null только у exact, у approximate — 50..5000',
    path: ['location_radius_m'],
  });
export type ListingRow = z.infer<typeof ListingRowSchema>;

export const DistrictRowSchema = z.object({
  slug,
  parent_slug: slug.nullable(),
  name: I18nTextSchema,
  lat,
  lng,
  sort_order: z.int(),
});
export type DistrictRow = z.infer<typeof DistrictRowSchema>;

export const FxRateRowSchema = z.object({
  rate_date: z.iso.date(),
  usd_gel: z.number().positive().lt(100),
});
export type FxRate = z.infer<typeof FxRateRowSchema>;

/**
 * Корень `_import/listings.json` (пишет `tbilisi_import.py prepare`): строки — те же, что отдаёт Supabase.
 * Записи проверяем по одной (невалидная пропускается и пишется в консоль), поэтому здесь — `unknown`.
 */
export const LocalFileSchema = z.object({
  schema_version: z.literal(1),
  generated_at: z.iso.datetime({ offset: true }),
  select: z.string(),
  listings: z.array(z.unknown()),
  districts: z.array(z.unknown()),
});

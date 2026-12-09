/**
 * ВСЕ имена Supabase, которыми пользуется приложение, — в одном модуле (DATA-CONTRACT.md, раздел 1): переменные
 * окружения адреса и ключа, таблицы, строки select, порядок, бакет фото, адреса выборок и кадров. Переименовать бакет
 * или увести таблицы Тбилиси в свою схему Postgres (заголовок `Accept-Profile` у PostgREST) — правка только здесь.
 * Сейчас схема — `public`, как в контракте; переключения схемы нет (и заголовков у запросов нет — см. ниже).
 *
 * Модуль читают и приложение (supabase.ts, repo.ts), и сборка (vite.config: `<link rel="preload">` первой порции
 * объявлений в index.html — адрес обязан совпасть с запросом приложения символ в символ). Vite грузит его прямо в Node,
 * поэтому единственный импорт — `@catalog-kit/core/supabase` (без DOM, без import.meta.env).
 */
import { POSTGREST_PAGE, postgrestPageUrl, publicPhotoUrl, type PostgrestPageQuery } from '@catalog-kit/core/supabase';

/** Переменные окружения: адрес проекта и publishable-ключ (`sb_publishable_…`; секретный ключ во фронте — никогда). */
export const SUPABASE_ENV = { url: 'VITE_SUPABASE_URL', key: 'VITE_SUPABASE_PUBLISHABLE_KEY' } as const;

/** Таблицы (схема `public`). */
export const SUPABASE_TABLES = { listings: 'listings', districts: 'districts', fxRates: 'fx_rates' } as const;

/** Публичный бакет фото: `<path>-400.webp` / `<path>-1080.webp`. */
export const PHOTO_BUCKET = 'listing-photos';

export const PAGE = POSTGREST_PAGE;

/**
 * Колонки объявления — ДОСЛОВНО строка из контракта. `select=*` и другие колонки аноним читать не может
 * (права на уровне колонок → 401/403): это нарочно, служебные поля закрыты.
 */
export const LISTING_SELECT =
  'id,deal_type,price_usd,bedrooms,area_m2,floor,floors_total,district,address,lat,lng,location_precision,location_radius_m,renovation,new_building,pets_allowed,parking,min_term_months,commission_pct,description,listed_at,listing_photos(position,path,w,h)';
export const DISTRICT_SELECT = 'slug,parent_slug,name,lat,lng,sort_order';
export const FX_SELECT = 'rate_date,usd_gel';

export interface SupabaseTarget {
  /** Адрес проекта без «/» в конце: `https://<ref>.supabase.co`. */
  url: string;
  key: string;
}

/**
 * Адрес и ключ из окружения (приложение передаёт `import.meta.env`, vite.config — результат `loadEnv`).
 * Чего-то нет — null.
 */
export function readSupabaseEnv(env: Readonly<Record<string, unknown>>): SupabaseTarget | null {
  const url = env[SUPABASE_ENV.url];
  const key = env[SUPABASE_ENV.key];
  if (typeof url !== 'string' || typeof key !== 'string' || !url.trim() || !key.trim()) return null;
  return { url: url.trim().replace(/\/+$/, ''), key: key.trim() };
}

/** Опубликованные объявления, новые сверху (стабильный порядок нужен и порциям), фото по порядку. */
const LISTINGS_QUERY: PostgrestPageQuery = {
  from: SUPABASE_TABLES.listings,
  select: LISTING_SELECT,
  // status=eq.published можно не писать (RLS), но с ним запрос попадает в частичный индекс
  filters: { status: 'eq.published', 'listing_photos.order': 'position.asc' },
  order: 'listed_at.desc,id.desc',
  limit: PAGE,
};

const DISTRICTS_QUERY: PostgrestPageQuery = {
  from: SUPABASE_TABLES.districts,
  select: DISTRICT_SELECT,
  order: 'sort_order.asc,slug.asc',
  limit: PAGE,
};

/** Курс: последняя строка (0 или 1). */
const FX_QUERY: PostgrestPageQuery = { from: SUPABASE_TABLES.fxRates, select: FX_SELECT, order: 'rate_date.desc', limit: 1 };

/** Порция объявлений; первую index.html грузит заранее (<link rel="preload">) — адрес строит только эта функция. */
export function listingsPageUrl(base: string, key: string, offset = 0): string {
  return postgrestPageUrl(base, key, LISTINGS_QUERY, offset);
}

export function districtsPageUrl(base: string, key: string, offset = 0): string {
  return postgrestPageUrl(base, key, DISTRICTS_QUERY, offset);
}

export function fxRateUrl(base: string, key: string): string {
  return postgrestPageUrl(base, key, FX_QUERY, 0);
}

/** Кадр из бакета: `supabasePhotoUrl(base, '123/01', 400)` → `…/storage/v1/object/public/listing-photos/123/01-400.webp`. */
export function supabasePhotoUrl(base: string, src: string, size: number): string {
  return publicPhotoUrl(base, PHOTO_BUCKET, src, size);
}

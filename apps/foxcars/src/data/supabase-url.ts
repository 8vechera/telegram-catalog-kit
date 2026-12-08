/**
 * Адрес выборки лотов из Supabase: его строят и приложение (supabase.ts), и сборка (vite.config: <link rel="preload">
 * в index.html — запрос начинается параллельно с загрузкой кода). Единственная зависимость — `@catalog-kit/core/supabase`
 * (без импортов и без DOM: vite.config грузит её прямо в Node).
 */
import { POSTGREST_PAGE, postgrestPageUrl, type PostgrestPageQuery } from '@catalog-kit/core/supabase';

export const BUCKET = 'car-photos';
export const PAGE = POSTGREST_PAGE;

/** Колонки ровно под Car (служебные status/imported_at/updated_at фронту не нужны). */
export const CAR_SELECT = [
  'id',
  'source_post_id',
  'source_date',
  'source_edit_date',
  'source_url',
  'title',
  'year',
  'make',
  'model',
  'trim',
  'body',
  'price_usd',
  'mileage_mi',
  'mileage_actual',
  'engine_l',
  'turbo',
  'power_hp',
  'fuel',
  'transmission',
  'drive',
  'run_drive',
  'run_drive_text',
  'keys',
  'airbags_deployed',
  'damage',
  'title_type',
  'title_state',
  'title_note',
  'seller',
  'state',
  'state_code',
  'auction_date',
  'vin_masked',
  'flags',
  'raw_text',
  'car_photos(position,path,w,h)',
].join(',');

/** Выборка лотов: только опубликованные, свежие посты сверху (порядок нужен и для порций). */
const CARS_QUERY: PostgrestPageQuery = {
  from: 'cars',
  select: CAR_SELECT,
  filters: { status: 'eq.published' },
  order: 'source_post_id.desc',
  limit: PAGE,
};

/**
 * URL порции — первую index.html заранее загружает через <link rel="preload"> (см. vite.config). Ключ — в адресе
 * (ядро: postgrestPageUrl), чтобы запрос совпал с preload.
 */
export function carsPageUrl(base: string, key: string, offset = 0): string {
  return postgrestPageUrl(base, key, CARS_QUERY, offset);
}

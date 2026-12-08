/**
 * Источник P2: Supabase — таблицы cars + car_photos (PostgREST) и публичный бакет car-photos.
 *
 * Ключ — publishable (sb_publishable_…): он публичный по замыслу, база отдаёт по нему только
 * опубликованные лоты (RLS, см. supabase/migrations). Все лоты грузим сразу (порциями по 1000 — предел
 * PostgREST) и фильтруем в браузере тем же движком, что и раньше: при ~1000 лотах это быстрее запроса
 * к базе на каждый клик — фасеты мгновенные. Когда лотов станет > ~3000 — перенести фильтры в RPC.
 */
import { fetchAllPages, publicPhotoUrl } from '@catalog-kit/core/supabase';
import { createMemoryRepo, type CarsRepository, type PhotoSize } from './repo';
import { BUCKET, carsPageUrl, PAGE } from './supabase-url';
import { validateCarsChunked } from './validate';

export { CAR_SELECT, carsPageUrl } from './supabase-url';

type Row = Record<string, unknown>;

/** Строка таблицы → форма Car из schema.ts (проверка — дальше, схемой). */
export function rowToCar(row: Row): unknown {
  const { source_post_id, source_date, source_edit_date, source_url, car_photos, ...rest } = row;
  const photos = Array.isArray(car_photos)
    ? (car_photos as Row[]).map((p) => ({ position: p['position'], src: p['path'], w: p['w'], h: p['h'] }))
    : [];
  return {
    ...rest,
    source: { post_id: source_post_id, date: source_date, edit_date: source_edit_date, url: source_url },
    media: { video: null, photos },
  };
}

/** Все опубликованные лоты порциями по 1000 (ядро: голый fetch — первая порция совпадает с preload из index.html). */
function fetchAllRows(base: string, key: string): Promise<Row[]> {
  return fetchAllPages<Row>((offset) => carsPageUrl(base, key, offset), PAGE);
}

export function supabasePhotoUrl(base: string, src: string, size: PhotoSize): string {
  return publicPhotoUrl(base, BUCKET, src, size);
}

export async function loadSupabaseRepo(base: string, key: string): Promise<CarsRepository> {
  const rows = await fetchAllRows(base, key);
  const report = await validateCarsChunked(rows.map(rowToCar));
  if (report.invalid.length > 0) {
    console.groupCollapsed(`[data] Supabase: ${String(report.invalid.length)} лотов не прошли схему — пропущены`);
    for (const bad of report.invalid) console.warn(`id=${String(bad.id)}\n${bad.error}`);
    console.groupEnd();
  }
  console.info(`[data] Supabase: ${String(report.cars.length)} машин`);
  return createMemoryRepo(report.cars, {
    source: 'supabase',
    demo: false,
    invalid: report.invalid.length,
    photoUrl: (src, size) => supabasePhotoUrl(base, src, size),
    videoUrl: () => null, // видео в базу не кладём (2+ ГБ): страница ведёт на пост в Telegram
  });
}

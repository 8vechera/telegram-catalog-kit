/**
 * Источник Supabase (DATA-CONTRACT.md): три выборки PostgREST ключом `sb_publishable_…` (роль anon — читает только
 * опубликованное, RLS) и публичный бакет фото. Все объявления грузим сразу (порциями по 1000) и фильтруем в браузере
 * движком ядра — как FoxCars. Курс упал или его нет — показываем только USD. Имена таблиц, select и бакет —
 * supabase-config.ts.
 */
import { fetchAllPages } from '@catalog-kit/core/supabase';
import { createMemorySource, type LoadedSource } from './repo';
import { FxRateRowSchema, type FxRate } from './schema';
import {
  districtsPageUrl,
  fxRateUrl,
  listingsPageUrl,
  PAGE,
  supabasePhotoUrl,
  type SupabaseTarget,
} from './supabase-config';
import { logReport, validateAll } from './validate';

/** Последний курс; строк нет, запрос упал или строка кривая — null (тогда только USD). */
export async function fetchFxRate({ url, key }: SupabaseTarget): Promise<FxRate | null> {
  try {
    const res = await fetch(fxRateUrl(url, key));
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown[];
    const parsed = FxRateRowSchema.safeParse(rows[0]);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function loadSupabaseSource(target: SupabaseTarget): Promise<LoadedSource> {
  const { url, key } = target;
  // объявления — голым fetch: первая порция совпадает с <link rel="preload"> из index.html
  const [rows, districtRows, fx] = await Promise.all([
    fetchAllPages((offset) => listingsPageUrl(url, key, offset), PAGE),
    fetchAllPages((offset) => districtsPageUrl(url, key, offset), PAGE),
    fetchFxRate(target),
  ]);
  const report = await validateAll(rows, districtRows);
  logReport('Supabase', report);
  return createMemorySource(
    report.listings,
    { districts: report.districts, fx },
    {
      source: 'supabase',
      demo: false,
      invalid: report.invalid.length,
      photoUrl: (src, size) => supabasePhotoUrl(url, src, size),
    },
  );
}

/**
 * DEV-ONLY источник: выгрузка `apps/tbilisi/_import/` через dev-сервер Vite (`/__import/*`, vite/import-server.ts).
 * Импортируется динамически только в dev — в production-сборку не попадает (LOCAL_ALLOWED в repo.ts).
 * Курса в файле нет — берём курс из контракта (LOCAL_FX_RATE).
 */
import { z } from 'zod';
import { createMemorySource, type LoadedSource } from './repo';
import { LOCAL_FX_RATE, LocalFileSchema } from './schema';
import { logReport, validateAll } from './validate';

const BASE = '/__import/';

export function importUrl(path: string): string {
  return BASE + path.split('/').map(encodeURIComponent).join('/');
}

/** null — файла нет (404): вызывающий откатится на фикстуры. Иначе — источник или ошибка. */
export async function loadLocalSource(): Promise<LoadedSource | null> {
  const res = await fetch(importUrl('listings.json'));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`listings.json: HTTP ${String(res.status)}`);
  const json: unknown = await res.json();
  const file = LocalFileSchema.safeParse(json);
  if (!file.success) {
    console.error('[data] listings.json не прошёл проверку корня:\n' + z.prettifyError(file.error));
    throw new Error('listings.json: неверный формат (см. консоль)');
  }
  const report = await validateAll(file.data.listings, file.data.districts);
  logReport('listings.json', report);
  return createMemorySource(
    report.listings,
    { districts: report.districts, fx: LOCAL_FX_RATE },
    {
      source: 'local',
      demo: false,
      invalid: report.invalid.length,
      generatedAt: file.data.generated_at,
      photoUrl: (src, size) => importUrl(`photos/${src}-${String(size)}.webp`),
    },
  );
}

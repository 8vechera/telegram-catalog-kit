/**
 * DEV-ONLY источник: выгрузка FoxCars из apps/foxcars/_import/ через dev-сервер Vite (`/__import/*`).
 * Импортируется динамически только в dev и в сборке `build:local` (dist-local) — в обычную
 * production-сборку не попадает (см. LOCAL_ALLOWED в repo.ts).
 */
import { z } from 'zod';
import { CarsEnvelopeSchema } from './schema';
import { createMemoryRepo, type CarsRepository, type PhotoSize } from './repo';
import { validateCarsChunked } from './validate';

export { validateCars, validateCarsChunked, type ValidationReport } from './validate';

const BASE = '/__import/';

export function importUrl(path: string): string {
  return BASE + path.split('/').map(encodeURIComponent).join('/');
}


/** null — файла нет (404): вызывающий откатится на фикстуры. Иначе — репозиторий или ошибка. */
export async function loadLocalRepo(): Promise<CarsRepository | null> {
  // без cache: 'no-store' — иначе браузер не возьмёт ответ <link rel="preload"> из index.html
  // (свежесть обеспечивает сервер: Cache-Control: no-cache)
  const res = await fetch(importUrl('cars.json'));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`cars.json: HTTP ${String(res.status)}`);
  const json: unknown = await res.json();
  const envelope = CarsEnvelopeSchema.safeParse(json);
  if (!envelope.success) {
    console.error('[data] cars.json не прошёл проверку корня:\n' + z.prettifyError(envelope.error));
    throw new Error('cars.json: неверный формат (см. консоль)');
  }
  const report = await validateCarsChunked(envelope.data.cars);
  if (report.invalid.length > 0) {
    console.groupCollapsed(`[data] cars.json: ${String(report.invalid.length)} записей не прошли схему — пропущены`);
    for (const bad of report.invalid) console.warn(`#${String(bad.index)} id=${String(bad.id)}\n${bad.error}`);
    console.groupEnd();
  }
  if (report.duplicates.length > 0) console.warn('[data] cars.json: дубли id пропущены:', report.duplicates);
  console.info(`[data] cars.json: ${String(report.cars.length)} машин (сгенерирован ${envelope.data.generated_at})`);

  return createMemoryRepo(report.cars, {
    source: 'local',
    demo: false,
    invalid: report.invalid.length,
    generatedAt: envelope.data.generated_at,
    photoUrl: (src: string, size: PhotoSize) => importUrl(`${src}-${String(size)}.webp`),
    videoUrl: (file: string) => importUrl(file),
  });
}

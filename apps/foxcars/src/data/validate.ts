/**
 * Проверка машин схемой (общая для всех источников: local-json в dev, supabase в проде): по одной,
 * невалидные и дубли id — в отчёт, остальные — в каталог; фото — по position.
 * Механика (по одной, порциями с передышкой) — в ядре (`@catalog-kit/core/data`); здесь — схема и вид машины.
 */
import { validateItems, validateItemsChunked, type ValidateOptions } from '@catalog-kit/core/data';
import { CarSchema, type Car } from './schema';

export interface ValidationReport {
  cars: Car[];
  invalid: { index: number; id: unknown; error: string }[];
  duplicates: string[];
}

function sortPhotos(photos: Car['media']['photos']): Car['media']['photos'] {
  return photos.slice().sort((a, b) => a.position - b.position);
}

const CAR_OPTIONS: ValidateOptions<Car> = {
  getId: (car) => car.id,
  normalize: (car) => ({ ...car, media: { ...car.media, photos: sortPhotos(car.media.photos) } }),
};

/** Проверить машины по одной: невалидные и дубли id — в отчёт, остальные — в каталог. */
export function validateCars(raw: readonly unknown[]): ValidationReport {
  const { items, invalid, duplicates } = validateItems(CarSchema, raw, CAR_OPTIONS);
  return { cars: items, invalid, duplicates };
}

/**
 * То же порциями с передышкой между ними: тысяча машин не держит главный поток одной длинной
 * задачей (страница отзывчива, пока идёт проверка). Результат — как у validateCars.
 */
export async function validateCarsChunked(raw: readonly unknown[], chunk = 200): Promise<ValidationReport> {
  const { items, invalid, duplicates } = await validateItemsChunked(CarSchema, raw, { ...CAR_OPTIONS, chunk });
  return { cars: items, invalid, duplicates };
}

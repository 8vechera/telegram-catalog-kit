/**
 * Проверка сырых строк (выгрузка в dev, Supabase в проде) схемами контракта: по одной, невалидные и дубли — в отчёт
 * и в консоль, остальные — в каталог (toListing). Механика — ядро (`validateItems*`).
 */
import { validateItems, validateItemsChunked } from '@catalog-kit/core/data';
import { indexDistricts, toListing, type Listing } from './listing';
import { DistrictRowSchema, ListingRowSchema, type DistrictRow } from './schema';

export interface LoadReport {
  listings: Listing[];
  districts: DistrictRow[];
  invalid: { index: number; id: unknown; error: string }[];
  duplicates: string[];
}

/** Районы: невалидные — пропуск (в консоль), порядок — sort_order, потом slug. */
export function validateDistricts(raw: readonly unknown[]): DistrictRow[] {
  const report = validateItems(DistrictRowSchema, raw, { getId: (d) => d.slug });
  for (const bad of report.invalid) console.warn(`[data] район #${String(bad.index)} пропущен:\n${bad.error}`);
  return report.items.sort((a, b) => a.sort_order - b.sort_order || a.slug.localeCompare(b.slug));
}

/** Объявления + районы → каталог. Порциями с передышкой: при сотнях объявлений страница остаётся отзывчивой. */
export async function validateAll(rawListings: readonly unknown[], rawDistricts: readonly unknown[]): Promise<LoadReport> {
  const districts = validateDistricts(rawDistricts);
  const index = indexDistricts(districts);
  const report = await validateItemsChunked(ListingRowSchema, rawListings, { getId: (r) => String(r.id) });
  return {
    listings: report.items.map((row) => toListing(row, index)),
    districts,
    invalid: report.invalid,
    duplicates: report.duplicates,
  };
}

/** Невалидные и дубли — в консоль одной группой (источник: «listings.json», «Supabase»). */
export function logReport(source: string, report: LoadReport): void {
  if (report.invalid.length > 0) {
    console.groupCollapsed(`[data] ${source}: ${String(report.invalid.length)} объявлений не прошли схему — пропущены`);
    for (const bad of report.invalid) console.warn(`#${String(bad.index)} id=${String(bad.id)}\n${bad.error}`);
    console.groupEnd();
  }
  if (report.duplicates.length > 0) console.warn(`[data] ${source}: дубли id пропущены:`, report.duplicates);
  console.info(`[data] ${source}: ${String(report.listings.length)} объявлений, ${String(report.districts.length)} районов`);
}

/**
 * Проверка записей схемой zod (общая для всех источников: выгрузка в dev, Supabase в проде): по одной, невалидные
 * и дубли id — в отчёт, остальные — в каталог. Схема — любая zod 4 (`zod` или `zod/mini`): работаем через
 * `zod/v4/core`, как советует zod авторам библиотек.
 */
import { prettifyError, safeParse, type $ZodType, type output } from 'zod/v4/core';

export interface ValidationReport<T> {
  items: T[];
  invalid: { index: number; id: unknown; error: string }[];
  duplicates: string[];
}

export interface ValidateOptions<T> {
  getId: (item: T) => string;
  /** Довести принятую запись до вида каталога (например, отсортировать фото по position). */
  normalize?: (item: T) => T;
}

function emptyReport<T>(): ValidationReport<T> {
  return { items: [], invalid: [], duplicates: [] };
}

/** Проверить одну запись и разложить по отчёту (seen — уже принятые id). */
function validateOne<S extends $ZodType>(
  schema: S,
  item: unknown,
  index: number,
  report: ValidationReport<output<S>>,
  seen: Set<string>,
  options: ValidateOptions<output<S>>,
): void {
  const parsed = safeParse(schema, item);
  if (!parsed.success) {
    const id = item !== null && typeof item === 'object' ? (item as Record<string, unknown>)['id'] : undefined;
    report.invalid.push({ index, id, error: prettifyError(parsed.error) });
    return;
  }
  const id = options.getId(parsed.data);
  if (seen.has(id)) {
    report.duplicates.push(id);
    return;
  }
  seen.add(id);
  report.items.push(options.normalize ? options.normalize(parsed.data) : parsed.data);
}

/** Проверить записи по одной: невалидные и дубли id — в отчёт, остальные — в каталог. */
export function validateItems<S extends $ZodType>(
  schema: S,
  raw: readonly unknown[],
  options: ValidateOptions<output<S>>,
): ValidationReport<output<S>> {
  const report = emptyReport<output<S>>();
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    validateOne(schema, item, index, report, seen, options);
  });
  return report;
}

/**
 * То же порциями с передышкой между ними: тысяча записей не держит главный поток одной длинной задачей
 * (страница отзывчива, пока идёт проверка). Результат — как у validateItems.
 */
export async function validateItemsChunked<S extends $ZodType>(
  schema: S,
  raw: readonly unknown[],
  options: ValidateOptions<output<S>> & { chunk?: number },
): Promise<ValidationReport<output<S>>> {
  const chunk = options.chunk ?? 200;
  const report = emptyReport<output<S>>();
  const seen = new Set<string>();
  for (let start = 0; start < raw.length; start += chunk) {
    if (start > 0) await yieldToMain();
    const end = Math.min(raw.length, start + chunk);
    for (let i = start; i < end; i++) validateOne(schema, raw[i], i, report, seen, options);
  }
  return report;
}

/** Отдать управление браузеру (ввод, отрисовка) и продолжить следующей задачей. */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

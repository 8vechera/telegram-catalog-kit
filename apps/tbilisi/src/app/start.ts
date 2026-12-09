import { parseStartParam } from '@catalog-kit/core';

/**
 * Номер квартиры из параметра запуска Mini App: `t.me/<bot>/<app>?startapp=123` (контракт: «диплинк startapp=123»)
 * или `listing_123`. Ядро разбирает только вид `kind_value`, голое число — здесь. Иначе — null (откроется каталог).
 */
export function listingIdFromStart(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{1,9}$/.test(trimmed)) return trimmed;
  const parsed = parseStartParam(trimmed);
  return parsed?.kind === 'listing' && /^\d{1,9}$/.test(parsed.value) ? parsed.value : null;
}

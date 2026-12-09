import { useState } from 'react';
import type { Currency } from '../../format';

const KEY = 'tbilisi.currency';

function read(): Currency {
  try {
    return globalThis.localStorage.getItem(KEY) === 'GEL' ? 'GEL' : 'USD';
  } catch {
    return 'USD';
  }
}

/**
 * Валюта фильтра цены ($ / ₾) — только показ: в URL цена всегда в долларах (договор в USD). Выбор запоминается.
 * Курса нет (fx = null) — всегда доллары.
 */
export function useCurrencyPreference(hasRate: boolean): [Currency, (c: Currency) => void] {
  const [currency, setCurrency] = useState<Currency>(read);
  const set = (c: Currency) => {
    setCurrency(c);
    try {
      globalThis.localStorage.setItem(KEY, c);
    } catch {
      /* не запомнили — не страшно */
    }
  };
  return [hasRate ? currency : 'USD', set];
}

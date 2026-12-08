/**
 * Числа, деньги и даты по локали Intl (`en-US`, `ru-RU`, `ka-GE` — см. intlLocale в `@catalog-kit/core/i18n`).
 * Язык меняется на лету (Тбилиси: EN / RU / KA) → форматтеры берутся по локали из кэша, а не создаются один раз
 * при загрузке модуля. Чистые функции, без DOM.
 */
import { todayIso } from './catalog/engine';

/**
 * Свои символы валют вместо Intl: в `ru-RU` Intl пишет лари буквой «ლ», а нужен знак «₾»; доллар — «$»
 * в любой локали (не «US$»). Место символа (до или после числа) и пробелы — по правилам локали.
 */
export const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = { USD: '$', GEL: '₾' };

export interface LocaleFormat {
  readonly locale: string;
  /** Целое с разделителями разрядов: en-US «9,900», ru-RU / ka-GE «9 900». */
  number(n: number): string;
  /** Дробное с min…max знаками: decimal(2, 1, 2) → «2.0» (en) / «2,0» (ru). */
  decimal(n: number, minFraction: number, maxFraction: number): string;
  /** «2026-12-03» → en «Dec 3», ru «3 дек», ka «3 დეკ» (без точки сокращения). */
  shortDate(date: string): string;
  /** «2026-12-03» → en «December 3, 2026», ru «3 декабря 2026 г.», ka «3 დეკემბერი, 2026». */
  longDate(date: string): string;
}

/** «2026-12-03» (или полная ISO-строка) → полночь этого дня по UTC. */
export function parseIsoDate(date: string): Date {
  return new Date(`${date.slice(0, 10)}T00:00:00Z`);
}

/** Дней от today до date (обе YYYY-MM-DD): завтра → 1, вчера → -1. */
export function daysUntil(date: string, today: string = todayIso()): number {
  return Math.round((parseIsoDate(date).getTime() - parseIsoDate(today).getTime()) / 86_400_000);
}

function memo<V>(create: (key: string) => V): (key: string) => V {
  const cache = new Map<string, V>();
  return (key) => {
    let value = cache.get(key);
    if (value === undefined) {
      value = create(key);
      cache.set(key, value);
    }
    return value;
  };
}

function createLocaleFormat(locale: string): LocaleFormat {
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const decimals = memo((key) => {
    const [min, max] = key.split('-').map(Number);
    return new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max });
  });
  const dayMonth = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dayMonthYear = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return {
    locale,
    number: (n) => integer.format(n),
    decimal: (n, minFraction, maxFraction) => decimals(`${String(minFraction)}-${String(maxFraction)}`).format(n),
    shortDate: (date) => dayMonth.format(parseIsoDate(date)).replace('.', ''),
    longDate: (date) => dayMonthYear.format(parseIsoDate(date)),
  };
}

/** Форматтеры локали (Intl-объекты создаются один раз на локаль). */
export const localeFormat: (locale: string) => LocaleFormat = memo(createLocaleFormat);

const moneyFormat = memo((key) => {
  const [locale = 'en-US', currency = 'USD'] = key.split('|');
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
});

/**
 * Деньги без копеек по локали: en-US «$85,000» / «₾230,000», ru-RU и ka-GE «85 000 $» / «230 000 ₾».
 * Символ — из CURRENCY_SYMBOLS (нет там — как у Intl), место и пробелы — по правилам локали.
 */
export function formatMoney(amount: number, currency: string, locale: string): string {
  const symbol = CURRENCY_SYMBOLS[currency];
  return moneyFormat(`${locale}|${currency}`)
    .formatToParts(amount)
    .map((part) => (part.type === 'currency' && symbol !== undefined ? symbol : part.value))
    .join('');
}

/**
 * Грузинский есть в Intl не везде. В Chromium на компьютере (Edge, Chrome; проверено в Edge 08.12) данных ICU для `ka`
 * нет, и Intl молча берёт язык системы: в грузинском интерфейсе было «7 декабря 2026 г.». Поэтому:
 *   - числа: у локали без данных берём «двойника» с теми же правилами CLDR — ka → pl-PL (разделитель разрядов —
 *     неразрывный пробел с 5 цифр: 3108, 12 450; дробная часть через запятую). Совпадение проверяет intl.test.ts;
 *   - даты: названия месяцев — свои, как в CLDR ka («7 დეკემბერი, 2026», «7 დეკ»), если Intl их не знает.
 * Там, где ka есть (iOS, Android, Node), всё идёт через Intl как обычно.
 */
import { localeFormat } from '@catalog-kit/core';

/** Intl знает эту локаль (а не подставляет язык системы). */
export function intlSupports(locale: string): boolean {
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([locale]).length > 0;
  } catch {
    return false;
  }
}

const base = (locale: string) => locale.split('-')[0] ?? locale;

/** Локаль с теми же правилами чисел (CLDR) — для языков, которых нет в ICU браузера. */
const NUMBER_TWINS: Readonly<Record<string, string>> = { ka: 'pl-PL' };

/** Локаль для чисел: сама, а если Intl её не знает — «двойник» по правилам чисел. */
export function numberLocale(locale: string, supported = intlSupports(locale)): string {
  return supported ? locale : (NUMBER_TWINS[base(locale)] ?? locale);
}

interface MonthNames {
  long: readonly string[];
  short: readonly string[];
  longDate: (day: number, month: string, year: number) => string;
  shortDate: (day: number, month: string) => string;
}

/** Месяцы CLDR для языков, которых может не быть в ICU браузера (форма — как у Intl в Node). */
const MONTHS: Readonly<Record<string, MonthNames>> = {
  ka: {
    long: [
      'იანვარი',
      'თებერვალი',
      'მარტი',
      'აპრილი',
      'მაისი',
      'ივნისი',
      'ივლისი',
      'აგვისტო',
      'სექტემბერი',
      'ოქტომბერი',
      'ნოემბერი',
      'დეკემბერი',
    ],
    short: ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'],
    longDate: (day, month, year) => `${String(day)} ${month}, ${String(year)}`,
    shortDate: (day, month) => `${String(day)} ${month}`,
  },
};

export interface DateFormat {
  /** «7 December 2026» / «7 декабря 2026 г.» / «7 დეკემბერი, 2026». */
  longDate(date: string): string;
  /** «Dec 7» / «7 дек» / «7 დეკ». */
  shortDate(date: string): string;
}

/** Даты (YYYY-MM-DD или ISO; день — по UTC, как в ядре). Intl не знает языка — свои названия месяцев. */
export function dateFormat(locale: string, supported = intlSupports(locale)): DateFormat {
  const names = MONTHS[base(locale)];
  if (supported || !names) {
    const f = localeFormat(locale);
    return { longDate: (d) => f.longDate(d), shortDate: (d) => f.shortDate(d) };
  }
  const parts = (date: string) => {
    const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
    return { day: d.getUTCDate(), month: d.getUTCMonth(), year: d.getUTCFullYear() };
  };
  return {
    longDate(date) {
      const { day, month, year } = parts(date);
      return names.longDate(day, names.long[month] ?? '', year);
    },
    shortDate(date) {
      const { day, month } = parts(date);
      return names.shortDate(day, names.short[month] ?? '');
    },
  };
}

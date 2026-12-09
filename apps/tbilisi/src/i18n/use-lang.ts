import { useMemo } from 'react';
import { useAppLanguage } from '@catalog-kit/core/react';
import type { Lang } from '../data/constants';
import { appI18n } from '.';
import { dateFormat, numberLocale, type DateFormat } from './intl';

export interface LangInfo {
  /** Язык интерфейса — он же ключ текстов из базы (`address[lang]`). */
  lang: Lang;
  /** Локаль Intl для чисел (localeFormat, formatAmount). Нет грузинского в ICU браузера — двойник (intl.ts). */
  locale: string;
  /** Даты на языке интерфейса (с запасными названиями месяцев для грузинского). */
  dates: DateFormat;
}

/** Язык интерфейса, локаль для чисел и формат дат. */
export function useLang(): LangInfo {
  const { language, locale } = useAppLanguage(appI18n);
  return useMemo(
    () => ({ lang: language, locale: numberLocale(locale), dates: dateFormat(locale) }),
    [language, locale],
  );
}

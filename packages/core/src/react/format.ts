import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { RangeFilterDef } from '../catalog/types';

/** Формат чисел по языку i18n (ru: «12 500»). */
export function useNumberFormat(): (n: number) => string {
  const { i18n } = useTranslation();
  const lang = i18n.language || 'ru';
  return useMemo(() => {
    const nf = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
    return (n: number) => nf.format(n);
  }, [lang]);
}

/** Число для фильтра-диапазона: год без разделителей, деньги/пробег — с разделителями. */
export function formatRangeNumber<T>(def: RangeFilterDef<T>, n: number, fmt: (n: number) => string): string {
  return def.format === 'plain' ? String(n) : fmt(n);
}

/** Пересчёт в альтернативную единицу с округлением (мили → км до сотен). */
export function convertAlt(n: number, factor: number, round = 1): number {
  const v = n * factor;
  return round > 1 ? Math.round(v / round) * round : Math.round(v);
}

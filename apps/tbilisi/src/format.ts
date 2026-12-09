/**
 * Деньги, площадь, этаж, подписи квартиры — по языку интерфейса. Чистые функции: локаль Intl и `t` передаёт вызывающий
 * (язык меняется на лету). Знак валюты — ПЕРЕД числом во всех языках, как в макете: «$1,200 / mo», «≈ ₾3 108».
 */
import { localeFormat } from '@catalog-kit/core';
import type { TFunction } from 'i18next';
import type { Listing } from './data/listing';
import type { FxRate } from './data/schema';

export type Currency = 'USD' | 'GEL';

export const CURRENCY_SIGN: Readonly<Record<Currency, string>> = { USD: '$', GEL: '₾' };

/** «$1,200» (en) / «$1 200» (ru, ka). */
export function formatAmount(n: number, currency: Currency, locale: string): string {
  return CURRENCY_SIGN[currency] + localeFormat(locale).number(n);
}

/** Цена в лари: `Math.round(price_usd × usd_gel)` — целые лари (DATA-CONTRACT.md, раздел 4). Курса нет — null. */
export function toGel(usd: number, fx: FxRate | null): number | null {
  return fx ? Math.round(usd * fx.usd_gel) : null;
}

/** Лари → доллары (фильтр цены: в URL всегда доллары, договор аренды — в долларах). */
export function gelToUsd(gel: number, fx: FxRate): number {
  return Math.round(gel / fx.usd_gel);
}

/** Курс «2.5902» / «2,5902». */
export function formatRate(rate: number, locale: string): string {
  return localeFormat(locale).decimal(rate, 4, 4);
}

/** Площадь: «65», «61.5» / «61,5». */
export function formatArea(m2: number, locale: string): string {
  return localeFormat(locale).decimal(m2, 0, 1);
}

/** Радиус примерной зоны: 800 → «800 m», 1500 → «1.5 km». */
export function formatRadius(m: number, locale: string, units: { m: string; km: string }): string {
  const f = localeFormat(locale);
  return m >= 1000 ? `${f.decimal(m / 1000, 0, 1)} ${units.km}` : `${f.number(m)} ${units.m}`;
}

/** «Студия» / «2 спальни». */
export function roomsText(t: TFunction, bedrooms: number): string {
  return bedrooms === 0 ? t('card.studio') : t('card.beds', { count: bedrooms });
}

/** Этаж для карточки: «2/3 эт.» / «fl. 2/3»; этажности нет — «2 эт.»; этажа нет — null. */
export function floorText(t: TFunction, floor: number | null, total: number | null): string | null {
  if (floor === null) return null;
  return total === null ? t('card.floorOnly', { floor }) : t('card.floor', { floor, total });
}

/** Строка характеристик карточки: «2 спальни · 65 м² · 2/3 эт.». */
export function specsLine(t: TFunction, l: Pick<Listing, 'bedrooms' | 'area_m2' | 'floor' | 'floors_total'>, locale: string): string {
  const parts = [
    roomsText(t, l.bedrooms),
    l.area_m2 === null ? null : t('card.area', { value: formatArea(l.area_m2, locale) }),
    floorText(t, l.floor, l.floors_total),
  ];
  return parts.filter((p): p is string => p !== null).join(' · ');
}

/**
 * Форматирование данных машины для интерфейса (локаль — src/i18n/locale.ts). Числа и даты по локали — ядро
 * (`localeFormat`); здесь — машинное: пробег, объём, аукцион. Чистые функции — покрыты тестами.
 */
import { localeFormat, todayIso } from '@catalog-kit/core';
import { KM_PER_MILE } from './filters.config';
import type { Car } from './data/schema';
import { INTL_LOCALE } from './i18n/locale';

export { daysUntil } from '@catalog-kit/core';

const fmt = localeFormat(INTL_LOCALE);

export function formatNumber(n: number): string {
  return fmt.number(n);
}

/** 9900 → «$9,900» (en) / «$9 900» (ru): знак доллара всегда впереди, как в канале FoxCars. */
export function formatPrice(usd: number): string {
  return `$${fmt.number(usd)}`;
}

export function milesToKm(mi: number): number {
  return Math.round((mi * KM_PER_MILE) / 100) * 100;
}

/** 41200 → «41,200 mi · 66,300 km». */
export function formatMileage(mi: number, units: { mi: string; km: string }): string {
  return `${fmt.number(mi)} ${units.mi} · ${fmt.number(milesToKm(mi))} ${units.km}`;
}

export function carHeading(car: Pick<Car, 'year' | 'make' | 'model'>): string {
  return `${String(car.year)} ${car.make} ${car.model}`;
}

export type AuctionStatus = 'upcoming' | 'today' | 'passed';

export function auctionStatus(date: string, today: string = todayIso()): AuctionStatus {
  if (date > today) return 'upcoming';
  if (date === today) return 'today';
  return 'passed';
}

/** «2026-12-03» → «Dec 3» (en) / «3 дек» (ru, без точки сокращения). */
export function formatShortDate(date: string): string {
  return fmt.shortDate(date);
}

/** «2026-12-03» → «December 3, 2026» (en) / «3 декабря 2026 г.» (ru). */
export function formatLongDate(date: string): string {
  return fmt.longDate(date);
}

/** Подписи повреждений → «Front end, Left side +1». */
export function shortDamage(damage: readonly string[], max = 2): string {
  if (damage.length === 0) return '';
  const head = damage.slice(0, max).join(', ');
  return damage.length > max ? `${head} +${String(damage.length - max)}` : head;
}

/** 2.5 → «2.5» (en) / «2,5» (ru), 2 → «2.0» (объём двигателя, как в объявлениях). */
export function formatLiters(l: number): string {
  return fmt.decimal(l, 1, 2);
}

/** Обложка: фото с position 0 (или первое). */
export function coverPhoto(car: Pick<Car, 'media'>): Car['media']['photos'][number] | null {
  const photos = car.media.photos;
  return photos.find((p) => p.position === 0) ?? photos[0] ?? null;
}

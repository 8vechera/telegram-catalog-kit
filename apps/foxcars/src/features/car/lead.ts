/**
 * Заявка и «Поделиться» — чистые функции (покрыты тестами).
 * P1: заявка не отправляется, есть только «Написать менеджеру» (t.me/<username>?text=…).
 * P3: Edge Function шлёт заявку менеджеру ботом; ссылка «поделиться» станет deep link
 * t.me/<bot>/<app>?startapp=car_<post_id>.
 */
import { normalizeTelegramUsername } from '@catalog-kit/core';
import type { TFunction } from 'i18next';
import type { Car } from '../../data/schema';
import { carHeading, formatPrice } from '../../format';

/** Ник менеджера из VITE_MANAGER_USERNAME; не задан или мусор — null (кнопка скрыта). */
export function managerUsername(raw: string | undefined = import.meta.env.VITE_MANAGER_USERNAME): string | null {
  return normalizeTelegramUsername(raw);
}

/**
 * Ссылка на страницу машины от текущего адреса: без query (там бывают параметры запуска
 * Telegram), маршрут — в hash (`#/car/fc-1`).
 */
export function carPageUrl(href: string, carId: string): string {
  const url = new URL(href);
  url.search = '';
  url.hash = `#/car/${encodeURIComponent(carId)}`;
  return url.toString();
}

/** Ссылка на лот для менеджера: пост в канале, если он в Telegram, иначе страница каталога. */
export function lotUrl(car: Pick<Car, 'source'>, pageUrl: string): string {
  return /^https:\/\/t\.me\//.test(car.source.url) ? car.source.url : pageUrl;
}

/** Готовый текст сообщения менеджеру: машина, частичный VIN, цена, ссылка на лот. */
export function buildLeadMessage(
  car: Pick<Car, 'year' | 'make' | 'model' | 'trim' | 'vin_masked' | 'price_usd' | 'source'>,
  pageUrl: string,
  t: TFunction,
): string {
  const title = [carHeading(car), car.trim].filter(Boolean).join(' ');
  return [
    t('lead.msgGreeting'),
    title,
    car.vin_masked ? t('lead.msgVin', { vin: car.vin_masked }) : null,
    car.price_usd !== null ? t('lead.msgPrice', { price: formatPrice(car.price_usd) }) : t('lead.msgPriceOnRequest'),
    t('lead.msgLot', { url: lotUrl(car, pageUrl) }),
  ]
    .filter((line): line is string => Boolean(line))
    .join('\n');
}

/** Короткий текст к ссылке «Поделиться»: «2021 TOYOTA CAMRY — $9 900». */
export function shareText(car: Pick<Car, 'year' | 'make' | 'model' | 'price_usd'>): string {
  const heading = carHeading(car);
  return car.price_usd !== null ? `${heading} — ${formatPrice(car.price_usd)}` : heading;
}

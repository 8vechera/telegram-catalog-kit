import { useNearViewport } from '@catalog-kit/core/react';
import { Link } from '@tanstack/react-router';
import { CircleCheck, Gauge, ImageOff, MapPin } from 'lucide-react';
import { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useRepo } from '../app/repo-context';
import type { Car } from '../data/schema';
import { carHeading, coverPhoto, formatMileage, formatPrice, shortDamage } from '../format';
import { useValueLabels } from '../i18n/labels';
import { AuctionBadge, TitleBadge } from './Badges';

interface CarCardProps {
  car: Car;
  /** Первые карточки экрана грузим сразу, остальные — лениво. */
  eager?: boolean;
  /** Самые первые (кандидаты в LCP) — с высоким приоритетом. */
  priority?: boolean;
}

/**
 * Ширина карточки в сетке (для выбора 400/1080 из srcset). Сетка: телефон — 2 колонки (px-3, gap 10);
 * от 792px — 3 колонки (контейнер ≥ 768); от 1024 — сайдбар 280 + gap 24 + px-6, 2 колонки,
 * пока контейнер < 768 (до 1120), затем 3; контейнер ограничен 1440.
 */
export const CARD_IMAGE_SIZES = [
  '(min-width: 1440px) 352px',
  '(min-width: 1120px) calc((100vw - 384px) / 3)',
  '(min-width: 1024px) calc((100vw - 368px) / 2)',
  '(min-width: 792px) calc((100vw - 56px) / 3)',
  'calc(50vw - 17px)',
].join(', ');

/** Карточка лота в сетке каталога. Вся карточка — ссылка на страницу машины. */
export const CarCard = memo(function CarCard({ car, eager = false, priority = false }: CarCardProps) {
  const { t } = useTranslation();
  const labels = useValueLabels();
  const repo = useRepo();
  const cover = coverPhoto(car);
  const heading = carHeading(car);
  const runs = car.run_drive === 'runs_drives';
  const state = labels.state(car);
  const damage = car.damage.map(labels.damage);
  // не первые карточки — картинка появляется в DOM, когда карточка подошла к экрану
  const mediaRef = useRef<HTMLDivElement>(null);
  const showImage = useNearViewport(mediaRef, !eager, '400px 0px');

  return (
    <Link
      to="/car/$id"
      params={{ id: car.id }}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.06)] ring-1 ring-line/60 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <div ref={mediaRef} className="relative aspect-[4/3] overflow-hidden bg-skeleton">
        {cover ? (
          showImage && (
            <img
              src={repo.photoUrl(cover.src, 400)}
              srcSet={`${repo.photoUrl(cover.src, 400)} 400w, ${repo.photoUrl(cover.src, 1080)} 1080w`}
              sizes={CARD_IMAGE_SIZES}
              alt={t('card.photoAlt', { title: heading, n: 1 })}
              width={cover.w}
              height={cover.h}
              loading={eager ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              // кандидатам в LCP — обычное декодирование (async может отложить отрисовку на кадр)
              decoding={priority ? 'auto' : 'async'}
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1 text-hint">
            <ImageOff size={28} aria-hidden="true" />
            <span className="text-xs">{t('card.noPhoto')}</span>
          </div>
        )}
        {/* без цвета (решено на ревью 02.12): тёмное «стекло» поверх фото */}
        {runs && (
          <span className="absolute top-2 left-2 inline-flex h-6 items-center gap-1 rounded-full bg-black/60 pr-2 pl-1.5 text-[11px] font-semibold text-white shadow-sm backdrop-blur-sm">
            <CircleCheck size={13} aria-hidden="true" />
            {t('card.runs')}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-2.5 @3xl:p-3">
        {/* название с годом — сверху, цена — под ним, цветом текста (решено на ревью 02.12) */}
        <h2 className="line-clamp-2 text-[13.5px] leading-snug font-semibold @3xl:text-[15px]">{heading}</h2>
        {car.trim && <p className="-mt-0.5 truncate text-xs text-hint">{car.trim}</p>}
        <p className="font-display text-[19px] leading-tight font-bold tabular-nums @3xl:text-xl" data-testid="card-price">
          {car.price_usd !== null ? (
            formatPrice(car.price_usd)
          ) : (
            <span className="text-base font-semibold text-hint">{t('card.priceOnRequest')}</span>
          )}
        </p>

        <p className="mt-0.5 flex items-center gap-1 text-xs text-fg/80 tabular-nums">
          <Gauge size={13} className="shrink-0 text-hint" aria-hidden="true" />
          <span className="truncate">
            {car.mileage_mi !== null
              ? formatMileage(car.mileage_mi, { mi: t('units.mi'), km: t('units.km') })
              : t('card.mileageUnknown')}
          </span>
        </p>
        {state && (
          <p className="flex items-center gap-1 text-xs text-fg/80">
            <MapPin size={13} className="shrink-0 text-hint" aria-hidden="true" />
            <span className="truncate">{state}</span>
          </p>
        )}

        <div className="mt-auto flex flex-wrap gap-1 pt-1.5">
          <TitleBadge titleType={car.title_type} />
          <AuctionBadge date={car.auction_date} />
        </div>
        {damage.length > 0 && (
          <p className="truncate text-[11.5px] text-hint" title={damage.join(', ')}>
            {shortDamage(damage)}
          </p>
        )}
      </div>
    </Link>
  );
});

/** Скелетон той же высоты, что карточка (без прыжков при загрузке). */
export function CarCardSkeleton() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] bg-surface ring-1 ring-line/60" aria-hidden="true">
      <div className="aspect-[4/3] animate-pulse bg-skeleton" />
      <div className="flex flex-col gap-2 p-2.5 @3xl:p-3">
        <div className="h-4 w-full animate-pulse rounded bg-skeleton" />
        <div className="h-5 w-20 animate-pulse rounded bg-skeleton" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-skeleton" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-skeleton" />
        <div className="mt-1 flex gap-1">
          <div className="h-6 w-16 animate-pulse rounded-md bg-skeleton" />
          <div className="h-6 w-20 animate-pulse rounded-md bg-skeleton" />
        </div>
      </div>
    </div>
  );
}

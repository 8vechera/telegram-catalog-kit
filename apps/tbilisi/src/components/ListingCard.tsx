import { useNearViewport } from '@catalog-kit/core/react';
import { Link } from '@tanstack/react-router';
import { Camera, ImageOff, MapPin, Percent, Sparkles } from 'lucide-react';
import { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useReference } from '../app/queries';
import { useRepo } from '../app/repo-context';
import { districtName, type Listing } from '../data/listing';
import { formatAmount, specsLine, toGel } from '../format';
import { useLang } from '../i18n/use-lang';

interface ListingCardProps {
  listing: Listing;
  /** Первые карточки экрана грузим сразу, остальные — когда подошли к экрану. */
  eager?: boolean;
  /** Самые первые (кандидаты в LCP) — с высоким приоритетом. */
  priority?: boolean;
}

/** Ширина фото карточки (выбор 400/1080 из srcset): телефон — одна колонка, от 640 — две, от 1024 — три. */
const CARD_IMAGE_SIZES = ['(min-width: 1024px) 352px', '(min-width: 640px) calc(50vw - 28px)', 'calc(100vw - 32px)'].join(', ');

const PILL = 'inline-flex h-[26px] items-center gap-[5px] rounded-pill pr-2.5 pl-2 text-xs leading-4 font-semibold whitespace-nowrap';

/**
 * Карточка квартиры (макет A1 / B1): фото 220 px с бейджами «Без комиссии» / «Новый ремонт» и числом фото; цена
 * «$1,200 / mo» и «≈ ₾3,108»; «2 спальни · 65 м² · 2/3 эт.»; район · адрес и #номер. В тёмной теме — без карточки:
 * фото со скруглением, ниже текст, между квартирами — линия. Вся карточка — ссылка на страницу квартиры.
 */
export const ListingCard = memo(function ListingCard({ listing, eager = false, priority = false }: ListingCardProps) {
  const { t } = useTranslation();
  const { lang, locale } = useLang();
  const repo = useRepo();
  const { fx, index } = useReference();
  const mediaRef = useRef<HTMLDivElement>(null);
  const showImage = useNearViewport(mediaRef, !eager, '400px 0px');

  const cover = listing.listing_photos[0];
  const photoCount = listing.listing_photos.length;
  const gel = toGel(listing.price_usd, fx);
  const district = districtName(listing.district, index, lang);
  const coverW = cover ? Math.min(400, cover.w) : 400;

  return (
    <Link
      to="/listing/$id"
      params={{ id: String(listing.id) }}
      data-testid="listing-card"
      className="group block overflow-hidden rounded-card bg-surface shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dark:overflow-visible dark:rounded-none dark:border-b dark:border-line dark:bg-transparent dark:pb-[18px] dark:shadow-none"
    >
      <div ref={mediaRef} className="relative aspect-[398/220] overflow-hidden bg-skeleton dark:rounded-photo">
        {cover ? (
          showImage && (
            <img
              src={repo.photoUrl(cover.path, 400)}
              srcSet={`${repo.photoUrl(cover.path, 400)} ${String(coverW)}w, ${repo.photoUrl(cover.path, 1080)} ${String(cover.w)}w`}
              sizes={CARD_IMAGE_SIZES}
              alt=""
              width={cover.w}
              height={cover.h}
              loading={eager ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              decoding={priority ? 'auto' : 'async'}
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          )
        ) : (
          <div className="flex size-full items-center justify-center text-hint">
            <ImageOff size={32} aria-hidden="true" />
          </div>
        )}

        {(listing.commission_pct === 0 || listing.renovation === 'new') && (
          <div className="absolute top-3 left-3 flex gap-1.5">
            {listing.commission_pct === 0 && (
              <span className={`${PILL} bg-pb text-pb-fee`}>
                <Percent size={13} strokeWidth={2.4} aria-hidden="true" />
                {t('card.noCommission')}
              </span>
            )}
            {listing.renovation === 'new' && (
              <span className={`${PILL} bg-pb text-pb-reno`}>
                <Sparkles size={13} strokeWidth={2.2} aria-hidden="true" />
                {t('card.newRenovation')}
              </span>
            )}
          </div>
        )}

        {photoCount > 1 && (
          <span
            className="absolute right-3 bottom-3 inline-flex h-[26px] items-center gap-[5px] rounded-pill bg-[rgb(20_16_12/0.62)] px-[9px] text-xs leading-4 font-semibold text-white tabular-nums"
            aria-label={t('card.photos', { count: photoCount })}
          >
            <Camera size={14} aria-hidden="true" />
            <span aria-hidden="true">{photoCount}</span>
          </span>
        )}
      </div>

      <div className="px-4 pt-3.5 pb-4 dark:px-0.5 dark:pt-3 dark:pb-0">
        <div className="flex items-baseline justify-between gap-2">
          <p className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
            <span className="text-[22px] leading-7 font-bold tracking-[-0.01em] tabular-nums dark:font-semibold" data-testid="card-price">
              {formatAmount(listing.price_usd, 'USD', locale)}
            </span>
            <span className="text-[15px] text-hint">{t('units.perMonth')}</span>
          </p>
          {gel !== null && (
            <p className="shrink-0 text-[15px] font-medium whitespace-nowrap text-hint tabular-nums">
              ≈ {formatAmount(gel, 'GEL', locale)}
            </p>
          )}
        </div>
        <p className="mt-1 truncate text-[15px] font-medium">{specsLine(t, listing, locale)}</p>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 text-[14px] text-hint">
            <MapPin size={16} className="shrink-0" aria-hidden="true" />
            <span className="truncate">
              {district} · {listing.address[lang]}
            </span>
          </p>
          <span className="shrink-0 text-[13px] font-medium text-fg-3 tabular-nums">#{listing.id}</span>
        </div>
      </div>
    </Link>
  );
});

/** Скелетон той же высоты, что карточка (без прыжков вёрстки при загрузке). */
export function ListingCardSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-card bg-surface shadow-card dark:rounded-none dark:border-b dark:border-line dark:bg-transparent dark:pb-[18px] dark:shadow-none"
      aria-hidden="true"
    >
      <div className="aspect-[398/220] animate-pulse bg-skeleton dark:rounded-photo" />
      <div className="flex flex-col gap-2 px-4 pt-3.5 pb-4 dark:px-0.5 dark:pt-3 dark:pb-0">
        <div className="h-7 w-40 animate-pulse rounded bg-skeleton" />
        <div className="h-4 w-3/4 animate-pulse rounded bg-skeleton" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-skeleton" />
      </div>
    </div>
  );
}

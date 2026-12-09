import { Link } from '@tanstack/react-router';
import { ImageOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useReference } from '../../app/queries';
import { useRepo } from '../../app/repo-context';
import { districtName, type Listing } from '../../data/listing';
import { formatAmount, specsLine, toGel } from '../../format';
import { useLang } from '../../i18n/use-lang';

interface MapListingCardProps {
  listing: Listing;
  onClose: () => void;
}

/**
 * Карточка квартиры поверх карты (макет A2 / B2): фото 104×104, цена «/ мес», «≈ ₾3 240 · без комиссии», «2 спальни ·
 * 65 м² · 2/3 эт.», «район · адрес · #750». Вся карточка — ссылка на страницу квартиры; крестик — отдельная кнопка
 * (не внутри ссылки).
 */
export function MapListingCard({ listing, onClose }: MapListingCardProps) {
  const { t } = useTranslation();
  const { lang, locale } = useLang();
  const repo = useRepo();
  const { fx, index } = useReference();
  const cover = listing.listing_photos[0];
  const gel = toGel(listing.price_usd, fx);
  const district = districtName(listing.district, index, lang);
  const second = [
    gel !== null ? `≈ ${formatAmount(gel, 'GEL', locale)}` : null,
    listing.commission_pct === 0 ? t('map.noCommission') : null,
  ].filter((s): s is string => s !== null);

  return (
    <div className="relative" data-testid="map-card" data-id={listing.id}>
      <Link
        to="/listing/$id"
        params={{ id: String(listing.id) }}
        className="flex h-32 gap-3 rounded-card bg-surface p-3 shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dark:border dark:border-line-2"
      >
        <div className="size-[104px] shrink-0 overflow-hidden rounded-[14px] bg-skeleton dark:rounded-lg">
          {cover ? (
            <img
              src={repo.photoUrl(cover.path, 400)}
              alt=""
              width={cover.w}
              height={cover.h}
              decoding="async"
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-hint">
              <ImageOff size={24} aria-hidden="true" />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[3px]">
          <p className="flex items-baseline gap-1 pr-7 whitespace-nowrap">
            <span className="text-xl leading-[26px] font-bold tracking-[-0.01em] tabular-nums dark:font-semibold">
              {formatAmount(listing.price_usd, 'USD', locale)}
            </span>
            <span className="text-sm text-hint">{t('units.perMonth')}</span>
          </p>
          {second.length > 0 && (
            <p className="truncate text-sm leading-[18px] font-medium text-hint tabular-nums">{second.join(' · ')}</p>
          )}
          <p className="truncate text-sm leading-5 font-medium">{specsLine(t, listing, locale)}</p>
          <p className="truncate text-[13px] leading-[18px] text-hint">
            {district} · {listing.address[lang]} · #{listing.id}
          </p>
        </div>
      </Link>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('map.closePreview')}
        className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-surface-2 text-fg"
        data-testid="map-card-close"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

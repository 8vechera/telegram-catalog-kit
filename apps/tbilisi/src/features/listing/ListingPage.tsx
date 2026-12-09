import { localeFormat } from '@catalog-kit/core';
import {
  Gallery,
  useInTelegram,
  useMediaQuery,
  useTelegramBackButton,
  useToast,
  type GalleryImage,
} from '@catalog-kit/core/react';
import { getRouteApi, Link, useCanGoBack, useRouter } from '@tanstack/react-router';
import { ArrowLeft, Check, ChevronLeft, ImageOff, MapPin, Percent } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useListing, useReference } from '../../app/queries';
import { useRepo } from '../../app/repo-context';
import { AppHeader } from '../../components/AppHeader';
import { DemoBadge } from '../../components/DemoBadge';
import { TelegramLogo, WhatsAppLogo } from '../../components/icons';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../../components/ui';
import { districtName, type Listing } from '../../data/listing';
import { formatAmount, formatRadius, roomsText, toGel } from '../../format';
import { useLang } from '../../i18n/use-lang';
import { ListingFacts } from './ListingFacts';
import { ListingMiniMap } from './ListingMiniMap';
import { ListingPageSkeleton } from './ListingPageSkeleton';
import { RequestSheet } from './RequestSheet';

const route = getRouteApi('/listing/$id');

/**
 * «Назад»: по истории, если пришли из каталога (фильтры в URL и прокрутка восстановятся); иначе (открыли по ссылке
 * startapp=123) — в каталог.
 */
function useGoBack() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  return () => {
    if (canGoBack) router.history.back();
    else void router.navigate({ to: '/', replace: true });
  };
}

/**
 * Страница квартиры (макет A4 / A7). Телефон: фото во всю ширину (кнопки Telegram — поверх, под ними затемнение),
 * лист деталей наезжает на фото, внизу — закреплённая панель «Написать в Telegram» + «WhatsApp». Десктоп: шапка,
 * галерея с миниатюрами слева, детали справа. «Назад» в Telegram — его нативная кнопка.
 */
export function ListingPage() {
  const { t } = useTranslation();
  const { id } = route.useParams();
  const listing = useListing(id);
  const goBack = useGoBack();
  const inTelegram = useInTelegram();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const toast = useToast(3200);

  useTelegramBackButton(goBack);

  const backButton = !inTelegram && (
    <button
      type="button"
      onClick={goBack}
      aria-label={t('app.back')}
      className="inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-[15px] font-medium hover:bg-surface-2"
      data-testid="back-button"
    >
      <ArrowLeft size={18} aria-hidden="true" />
      <span>{t('app.back')}</span>
    </button>
  );

  return (
    <>
      {(isDesktop || !listing.data) && <AppHeader left={backButton} right={<DemoBadge className="mr-1" />} />}
      <main className="min-h-dvh pb-32 lg:pb-12">
        {listing.isPending && <ListingPageSkeleton label={t('detail.loading')} />}

        {listing.isError && (
          <div role="alert" className="m-4 rounded-card bg-surface p-8 text-center">
            <h1 className="text-lg font-semibold">{t('core.errorTitle')}</h1>
            <p className="mt-1 text-sm text-hint">{t('core.errorText')}</p>
            <button
              type="button"
              onClick={() => void listing.refetch()}
              className={`mt-5 h-12 rounded-btn px-5 ${BUTTON_PRIMARY}`}
            >
              {t('core.retry')}
            </button>
          </div>
        )}

        {listing.isSuccess && listing.data === null && (
          <div className="mx-auto mt-10 max-w-md px-6 text-center" data-testid="listing-not-found">
            <h1 className="text-xl font-semibold">{t('detail.notFoundTitle')}</h1>
            <p className="mt-1 text-sm text-hint">{t('detail.notFoundText')}</p>
            <Link to="/" className={`mt-5 inline-flex h-12 items-center rounded-btn px-5 ${BUTTON_PRIMARY}`}>
              {t('app.toCatalog')}
            </Link>
          </div>
        )}

        {listing.data && (
          <ListingDetails
            key={listing.data.id}
            listing={listing.data}
            isDesktop={isDesktop}
            onBack={inTelegram ? null : goBack}
            onSent={toast.show}
          />
        )}
      </main>
      {toast.node}
    </>
  );
}

interface ListingDetailsProps {
  listing: Listing;
  isDesktop: boolean;
  /** Своя «Назад» поверх фото (телефон вне Telegram); null — в Telegram (нативная кнопка). */
  onBack: (() => void) | null;
  onSent: (message: string) => void;
}

function ListingDetails({ listing, isDesktop, onBack, onSent }: ListingDetailsProps) {
  const { t } = useTranslation();
  const { lang, locale, dates } = useLang();
  const repo = useRepo();
  const { fx, index } = useReference();
  const [requestOpen, setRequestOpen] = useState(false);

  const district = districtName(listing.district, index, lang);
  const heading = t('detail.heading', { rooms: roomsText(t, listing.bedrooms), district });
  const gel = toGel(listing.price_usd, fx);
  const listingNo = t('detail.listingNo', { id: listing.id });
  const exact = listing.location_precision === 'exact';

  useEffect(() => {
    document.title = `${heading} — ${t('app.docTitle')}`;
    return () => {
      document.title = t('app.docTitle');
    };
  }, [heading, t]);

  const images: GalleryImage[] = listing.listing_photos.map((p, i) => ({
    src: repo.photoUrl(p.path, 1080),
    thumbSrc: repo.photoUrl(p.path, 400),
    alt: t('detail.photoAlt', { title: heading, n: i + 1 }),
    width: p.w,
    height: p.h,
  }));

  const openRequest = () => {
    setRequestOpen(true);
  };

  return (
    <div className="mx-auto max-w-6xl lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:px-6 lg:pt-4">
      <h1 className="sr-only">{heading}</h1>

      <div className="listing-hero relative lg:sticky lg:top-[73px]">
        <Gallery
          images={images}
          label={t('detail.photosLabel', { title: heading })}
          aspectRatio={isDesktop ? '4 / 3' : '43 / 30'}
          empty={
            <div className="flex size-full flex-col items-center justify-center gap-2 text-hint">
              <ImageOff size={36} aria-hidden="true" />
              <span className="text-sm">{t('detail.noPhotos')}</span>
            </div>
          }
        />
        {/* телефон: затемнение сверху под кнопками Telegram / своей «Назад» */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[130px] bg-linear-to-b from-black/50 to-transparent lg:hidden"
        />
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={t('app.back')}
            className="absolute top-[calc(var(--safe-top)+12px)] left-3 z-10 flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm lg:hidden"
            data-testid="hero-back"
          >
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="relative z-10 -mt-6 rounded-t-3xl bg-page px-4 pt-5 lg:mt-0 lg:rounded-none lg:px-0 lg:pt-0 dark:rounded-t-[18px]">
        <div className="flex items-center justify-between gap-3">
          <p className="flex min-w-0 items-baseline gap-1 whitespace-nowrap">
            <span className="text-[30px] leading-9 font-bold tracking-[-0.02em] tabular-nums dark:font-semibold" data-testid="listing-price">
              {formatAmount(listing.price_usd, 'USD', locale)}
            </span>
            <span className="text-[17px] text-hint">{t('units.perMonth')}</span>
          </p>
          <span className="h-7 shrink-0 rounded-lg bg-surface-2 px-2.5 text-[13px] leading-7 font-semibold whitespace-nowrap text-hint">
            {listingNo}
          </span>
        </div>
        {gel !== null && (
          <p className="mt-0.5 text-[15px] font-medium text-hint tabular-nums">
            ≈ {formatAmount(gel, 'GEL', locale)} {t('units.perMonth')}
          </p>
        )}

        {listing.commission_pct !== null && (
          <p className="mt-3.5 flex min-h-11 items-center gap-2.5 rounded-xl bg-accent-soft px-3.5 py-2 text-sm" data-testid="fee-bar">
            <Percent size={18} strokeWidth={2.2} className="shrink-0 text-brand-ink" aria-hidden="true" />
            <span>
              <b className="font-semibold text-brand-ink">
                {listing.commission_pct === 0
                  ? t('detail.feeZeroTitle')
                  : t('detail.feeTitle', { value: localeFormat(locale).decimal(listing.commission_pct, 0, 1) })}
              </b>{' '}
              — {listing.commission_pct === 0 ? t('detail.feeZeroText') : t('detail.feeText')}
            </span>
          </p>
        )}

        <ListingFacts listing={listing} district={district} />

        <h2 className="mt-5 text-[17px] font-bold dark:font-semibold">{t('detail.description')}</h2>
        <p className="mt-1.5 text-[15px] leading-[1.4] whitespace-pre-line" data-testid="listing-description">
          {listing.description[lang]}
        </p>

        <div className="mt-5 flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold dark:font-semibold">{t('detail.location')}</h2>
          <span
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-sky-soft px-2 text-xs font-semibold whitespace-nowrap text-sky"
            data-testid="location-chip"
          >
            {exact && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
            {exact ? t('detail.exact') : t('detail.approximate')}
          </span>
        </div>
        <p className="mt-1.5 flex items-start gap-1.5 text-[15px] text-hint">
          <MapPin size={16} className="mt-[3px] shrink-0" aria-hidden="true" />
          <span>
            {listing.address[lang]}, {district}
          </span>
        </p>
        <ListingMiniMap listing={listing} address={`${listing.address[lang]}, ${district}`} />
        {!exact && listing.location_radius_m !== null && (
          <p className="mt-1 text-[13px] text-fg-3">
            {t('detail.approxHint', {
              value: formatRadius(listing.location_radius_m, locale, { m: t('units.m'), km: t('units.km') }),
            })}
          </p>
        )}

        <p className="mt-3.5 text-[13px] text-fg-3">
          {t('detail.posted', { date: dates.longDate(listing.listed_at) })} · {listingNo}
        </p>

        {/* телефон — закреплённая панель внизу; десктоп — кнопки под деталями */}
        <div
          role="group"
          aria-label={t('detail.contactsLabel')}
          className="fixed inset-x-0 bottom-0 z-20 flex gap-2.5 border-t border-line bg-bar px-4 pt-3 pb-[max(12px,var(--safe-bottom))] lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0"
        >
          <button
            type="button"
            onClick={openRequest}
            className={`flex h-[52px] min-w-0 flex-1 items-center justify-center gap-2 rounded-btn px-4 ${BUTTON_PRIMARY}`}
            data-testid="contact-telegram"
          >
            <TelegramLogo className="shrink-0" />
            <span className="line-clamp-2 text-center leading-tight">{t('detail.writeTelegram')}</span>
          </button>
          <button
            type="button"
            onClick={openRequest}
            className={`flex h-[52px] shrink-0 items-center justify-center gap-2 rounded-btn px-[18px] ${BUTTON_SECONDARY}`}
            data-testid="contact-whatsapp"
          >
            <WhatsAppLogo className="shrink-0 text-wa" />
            {t('detail.writeWhatsApp')}
          </button>
        </div>
      </div>

      <RequestSheet
        open={requestOpen}
        onClose={() => {
          setRequestOpen(false);
        }}
        listing={listing}
        onSent={onSent}
      />
    </div>
  );
}

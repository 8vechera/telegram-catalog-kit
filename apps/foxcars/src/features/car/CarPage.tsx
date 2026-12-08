import { copyText } from '@catalog-kit/core';
import { useInTelegram, useTelegramBackButton, useToast } from '@catalog-kit/core/react';
import { getRouteApi, Link, useCanGoBack, useRouter } from '@tanstack/react-router';
import { ArrowLeft, CarFront, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCar } from '../../app/queries';
import { AuctionBadge, RunsBadge, TitleBadge } from '../../components/Badges';
import { AppHeader } from '../../components/AppHeader';
import { DemoBadge } from '../../components/DemoBadge';
import { BUTTON_PRIMARY } from '../../components/ui';
import type { Car } from '../../data/schema';
import { carHeading, formatPrice } from '../../format';
import { useValueLabels } from '../../i18n/labels';
import { APP_LANG, POST_LANG } from '../../i18n/locale';
import { CarActions } from './CarActions';
import { CarGallery } from './CarGallery';
import { CarPageSkeleton } from './CarPageSkeleton';
import { CarSpecs, VinBlock } from './CarSpecs';
import { carPageUrl } from './lead';
import { LeadSheet } from './LeadSheet';

const route = getRouteApi('/car/$id');

/** Текст поста — на языке канала; в интерфейсе на другом языке его не показываем (всё из него — в характеристиках,
 *  оригинал — по кнопке «Пост в Telegram»). */
const SHOW_POST_TEXT = APP_LANG === POST_LANG;

/**
 * «Назад»: по истории, если пришли из каталога (фильтры в URL и прокрутка восстановятся);
 * иначе (открыли по ссылке startapp=car_…) — в каталог.
 */
function useGoBack() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  return () => {
    if (canGoBack) router.history.back();
    else void router.navigate({ to: '/', replace: true });
  };
}

/** Страница машины: галерея + видео, цена, характеристики группами, заявка, «поделиться». */
export function CarPage() {
  const { t } = useTranslation();
  const { id } = route.useParams();
  const car = useCar(id);
  const goBack = useGoBack();
  const inTelegram = useInTelegram();
  const toast = useToast();
  const [leadOpen, setLeadOpen] = useState(false);

  const openLead = () => {
    setLeadOpen(true);
  };

  // «Хочу эту машину» (MainButton / липкая панель) убрана 01.12 — заявка: кнопка «Связаться с менеджером»
  useTelegramBackButton(goBack);

  const heading = car.data ? carHeading(car.data) : '';
  useEffect(() => {
    if (heading) document.title = `${heading} — FoxCars`;
    else if (car.data === null) document.title = `${t('car.notFoundTitle')} — FoxCars`;
    return () => {
      document.title = t('app.docTitle');
    };
  }, [heading, car.data, t]);

  const copyVin = (vin: string) => {
    void copyText(vin).then((ok) => {
      toast.show(ok ? t('car.vinCopied') : t('car.copyFailed'));
    });
  };

  return (
    <>
      {/* в Mini App «Назад» — нативная кнопка Telegram, своей нет */}
      <AppHeader
        left={
          !inTelegram && (
            <button
              type="button"
              onClick={goBack}
              aria-label={t('car.backToCatalog')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-[15px] font-medium hover:bg-field"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              <span className="max-[359px]:sr-only">{t('car.back')}</span>
            </button>
          )
        }
        right={<DemoBadge className="mr-1 ml-auto" />}
      />
      <main className="mx-auto min-h-dvh max-w-6xl pb-6 lg:px-6 lg:pt-4 lg:pb-12">

      {car.isPending && <CarPageSkeleton label={t('car.loading')} />}

      {car.isError && (
        <div role="alert" className="m-3 rounded-[var(--radius-card)] bg-surface p-8 text-center">
          <h1 className="text-lg font-semibold">{t('core.errorTitle')}</h1>
          <p className="mt-1 text-sm text-hint">{t('core.errorText')}</p>
          <button
            type="button"
            onClick={() => void car.refetch()}
            className={`mt-5 inline-flex h-11 items-center rounded-xl px-5 ${BUTTON_PRIMARY}`}
          >
            {t('core.retry')}
          </button>
        </div>
      )}

      {car.isSuccess && car.data === null && <CarNotFound />}

      {car.data && (
        <>
          <CarDetails
            key={car.data.id}
            car={car.data}
            heading={heading}
            onContact={openLead}
            onCopyVin={copyVin}
            onToast={toast.show}
          />

          <LeadSheet
            car={car.data}
            heading={heading}
            open={leadOpen}
            onClose={() => {
              setLeadOpen(false);
            }}
            pageUrl={carPageUrl(window.location.href, car.data.id)}
          />
        </>
      )}

      {toast.node}
      </main>
    </>
  );
}

interface CarDetailsProps {
  car: Car;
  heading: string;
  /** «Связаться с менеджером» → лист заявки. */
  onContact: () => void;
  onCopyVin: (vin: string) => void;
  onToast: (text: string) => void;
}

function CarDetails({ car, heading, onContact, onCopyVin, onToast }: CarDetailsProps) {
  const { t } = useTranslation();
  const state = useValueLabels().state(car);
  return (
    <article className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-8">
      <div className="lg:sticky lg:top-[73px] lg:self-start">
        <CarGallery car={car} heading={heading} />
      </div>

      <div className="px-3 pt-4 lg:px-0 lg:pt-0">
        <h1 className="text-xl leading-tight font-bold lg:text-2xl">{heading}</h1>
        {car.trim && <p className="mt-0.5 text-[15px] text-hint">{car.trim}</p>}

        {/* цена — цветом текста (белая в тёмной теме), без оранжевого — решено на ревью 02.12 */}
        <p className="mt-3 font-display text-3xl font-bold tabular-nums lg:text-4xl" data-testid="car-price">
          {car.price_usd !== null ? formatPrice(car.price_usd) : t('card.priceOnRequest')}
        </p>
        <p className="mt-0.5 text-xs text-hint">{t('car.priceNote')}</p>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <TitleBadge titleType={car.title_type} />
          <AuctionBadge date={car.auction_date} />
          {car.run_drive === 'runs_drives' && <RunsBadge />}
          {state && (
            <span className="inline-flex h-6 items-center gap-1 text-[13px] text-hint">
              <MapPin size={13} aria-hidden="true" />
              {state}
            </span>
          )}
        </div>

        <div className="mt-4">
          <CarActions car={car} onToast={onToast} onContact={onContact} />
        </div>

        <h2 className="sr-only">{t('car.specsTitle')}</h2>
        <div className="mt-5 space-y-3">
          <CarSpecs car={car} />
          {car.vin_masked && (
            <VinBlock
              vin={car.vin_masked}
              onCopy={() => {
                if (car.vin_masked) onCopyVin(car.vin_masked);
              }}
            />
          )}
        </div>

        {SHOW_POST_TEXT && car.raw_text && (
          <details className="group mt-3 rounded-[var(--radius-card)] bg-surface px-4 py-3 ring-1 ring-line/60">
            <summary className="cursor-pointer text-[13px] font-semibold tracking-wide text-hint uppercase marker:text-hint">
              {t('car.descriptionTitle')}
            </summary>
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line">{car.raw_text}</p>
          </details>
        )}
      </div>
    </article>
  );
}

function CarNotFound() {
  const { t } = useTranslation();
  return (
    <div className="m-3 flex flex-col items-center rounded-[var(--radius-card)] bg-surface px-6 py-12 text-center lg:mx-auto lg:max-w-md">
      <CarFront size={40} className="text-hint" aria-hidden="true" />
      <h1 className="mt-3 text-lg font-semibold">{t('car.notFoundTitle')}</h1>
      <p className="mt-1 max-w-sm text-sm text-hint">{t('car.notFoundText')}</p>
      <Link to="/" className={`mt-5 inline-flex h-11 items-center rounded-xl px-5 ${BUTTON_PRIMARY}`}>
        {t('app.toCatalog')}
      </Link>
    </div>
  );
}

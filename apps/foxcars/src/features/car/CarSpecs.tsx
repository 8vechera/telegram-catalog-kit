import { Copy } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AuctionBadge } from '../../components/Badges';
import type { Car } from '../../data/schema';
import { useValueLabels } from '../../i18n/labels';
import { auctionStatus, daysUntil, formatLiters, formatLongDate, formatMileage, formatNumber } from '../../format';

interface Row {
  key: string;
  label: string;
  value: ReactNode;
}

interface Group {
  key: string;
  title: string;
  rows: Row[];
}

const notNull = <T,>(x: T | null | false | undefined): x is T => x !== null && x !== false && x !== undefined;

/** Строки группы без пустых (null / false / ''). */
const compact = (xs: readonly (Row | null | false | '' | undefined)[]): Row[] => xs.filter((x): x is Row => Boolean(x));

/** «через 2 дня» / «сегодня» / «прошёл». */
function useAuctionRelative() {
  const { t } = useTranslation();
  return (date: string): string => {
    const status = auctionStatus(date);
    if (status === 'passed') return t('car.auctionPassed');
    if (status === 'today') return t('car.auctionToday');
    const days = daysUntil(date);
    return days === 1 ? t('car.auctionTomorrow') : t('car.auctionIn', { count: days });
  };
}

/** Характеристики группами: Основное / Техника / Состояние / Аукцион. null-поля не показываем. */
export function CarSpecs({ car }: { car: Car }) {
  const { t } = useTranslation();
  const relative = useAuctionRelative();
  const labels = useValueLabels();
  const units = { mi: t('units.mi'), km: t('units.km') };

  const mileage =
    car.mileage_mi !== null
      ? [
          formatMileage(car.mileage_mi, units),
          car.mileage_actual === true ? t('car.actual') : car.mileage_actual === false ? t('car.notActual') : null,
        ]
          .filter(notNull)
          .join(' · ')
      : null;

  const engine =
    car.engine_l !== null
      ? [`${formatLiters(car.engine_l)} ${t('units.liters')}`, car.turbo ? t('car.turbo') : null].filter(notNull).join(', ')
      : car.turbo
        ? t('car.turbo')
        : null;

  const titleDoc = car.title_type ? (
    <>
      <span className="font-medium">{car.title_type}</span>
      {car.title_state && <span className="text-hint"> · {car.title_state}</span>}
      {car.title_note && <span className="mt-0.5 block text-[13px] text-hint">{labels.titleNote(car.title_note)}</span>}
    </>
  ) : null;

  const damage =
    car.damage.length > 0 ? (
      <ul className="flex flex-wrap gap-1.5">
        {car.damage.map((d) => (
          <li key={d} className="rounded-lg bg-neutral-bg px-2 py-0.5 text-[13px] text-neutral-text">
            {labels.damage(d)}
          </li>
        ))}
      </ul>
    ) : null;

  const groups: Group[] = [
    {
      key: 'main',
      title: t('car.groups.main'),
      rows: compact([
        { key: 'year', label: t('car.specs.year'), value: String(car.year) },
        { key: 'make', label: t('car.specs.make'), value: car.make },
        { key: 'model', label: t('car.specs.model'), value: car.model },
        car.trim && { key: 'trim', label: t('car.specs.trim'), value: car.trim },
        car.body.length > 0 && {
          key: 'body',
          label: t('car.specs.body'),
          value: car.body.map((b) => t(`enums.body.${b}`)).join(' / '),
        },
        mileage && { key: 'mileage', label: t('car.specs.mileage'), value: mileage },
      ]),
    },
    {
      key: 'tech',
      title: t('car.groups.tech'),
      rows: compact([
        engine && { key: 'engine', label: t('car.specs.engine'), value: engine },
        car.power_hp !== null && {
          key: 'power',
          label: t('car.specs.power'),
          value: `${formatNumber(car.power_hp)} ${t('units.hp')}`,
        },
        car.fuel && { key: 'fuel', label: t('car.specs.fuel'), value: t(`enums.fuel.${car.fuel}`) },
        car.transmission && {
          key: 'transmission',
          label: t('car.specs.transmission'),
          value: t(`enums.transmission.${car.transmission}`),
        },
        car.drive && { key: 'drive', label: t('car.specs.drive'), value: t(`enums.drive.${car.drive}`) },
      ]),
    },
    {
      key: 'condition',
      title: t('car.groups.condition'),
      rows: compact([
        car.run_drive && {
          key: 'runDrive',
          label: t('car.specs.runDrive'),
          value: t(`enums.run_drive.${car.run_drive}`),
        },
        car.keys !== null && { key: 'keys', label: t('car.specs.keys'), value: car.keys ? t('car.yes') : t('car.no') },
        car.airbags_deployed !== null && {
          key: 'airbags',
          label: t('car.specs.airbags'),
          value: car.airbags_deployed ? t('car.airbagsDeployed') : t('car.airbagsOk'),
        },
        damage && { key: 'damage', label: t('car.specs.damage'), value: damage },
        titleDoc && { key: 'title', label: t('car.specs.titleType'), value: titleDoc },
        car.seller && { key: 'seller', label: t('car.specs.seller'), value: labels.seller(car.seller) },
      ]),
    },
    {
      key: 'auction',
      title: t('car.groups.auction'),
      rows: compact([
        car.auction_date && {
          key: 'auction',
          label: t('car.specs.auctionDate'),
          value: (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {formatLongDate(car.auction_date)}
              <AuctionBadge date={car.auction_date} label={relative(car.auction_date)} />
            </span>
          ),
        },
        car.state && {
          key: 'state',
          label: t('car.specs.state'),
          value: car.state_code ? `${labels.state(car) ?? ''} (${car.state_code})` : labels.state(car),
        },
      ]),
    },
  ];

  return (
    <div className="space-y-3">
      {groups
        .filter((g) => g.rows.length > 0)
        .map((g) => (
          <section
            key={g.key}
            aria-labelledby={`specs-${g.key}`}
            className="rounded-[var(--radius-card)] bg-surface px-4 pt-3 pb-1 ring-1 ring-line/60"
          >
            <h2 id={`specs-${g.key}`} className="text-[13px] font-semibold tracking-wide text-hint uppercase">
              {g.title}
            </h2>
            <dl className="divide-y divide-line">
              {g.rows.map((r) => (
                <div key={r.key} className="grid grid-cols-[minmax(0,40%)_1fr] gap-3 py-2.5 text-[15px]">
                  <dt className="text-hint">{r.label}</dt>
                  <dd className="min-w-0 break-words">{r.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
    </div>
  );
}

/** Частичный VIN моноширинным + «скопировать». */
export function VinBlock({ vin, onCopy }: { vin: string; onCopy: () => void }) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="specs-vin"
      className="rounded-[var(--radius-card)] bg-surface px-4 py-3 ring-1 ring-line/60"
    >
      <h2 id="specs-vin" className="text-[13px] font-semibold tracking-wide text-hint uppercase">
        {t('car.groups.vin')}
      </h2>
      <div className="mt-1.5 flex items-center gap-2">
        <code className="min-w-0 flex-1 font-mono text-[16px] tracking-wider break-all" data-testid="vin">
          {vin}
        </code>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-field px-3 text-sm font-medium ring-1 ring-line ring-inset hover:bg-field-strong"
        >
          <Copy size={16} aria-hidden="true" />
          {t('car.copyVin')}
        </button>
      </div>
      <p className="mt-1.5 text-xs text-hint">{t('car.vinNote')}</p>
    </section>
  );
}

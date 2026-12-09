import type { RangeValue } from '@catalog-kit/core';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { FxRate } from '../../data/schema';
import { formatAmount, formatRate, type Currency } from '../../format';
import { useLang } from '../../i18n/use-lang';
import { fromThumbs, histogram, priceScale, toThumbs } from './price-scale';

interface PriceRangeProps {
  /** Фильтр из URL (USD). */
  value: RangeValue | null;
  /** Цены (USD) квартир, прошедших остальные фильтры: гистограмма и края шкалы. */
  prices: readonly number[];
  fx: FxRate | null;
  currency: Currency;
  onCurrencyChange: (c: Currency) => void;
  onChange: (value: RangeValue | undefined) => void;
}

/**
 * «Цена в месяц» (макет A3): переключатель $ USD / ₾ GEL, гистограмма, двойной ползунок, подписи краёв.
 * Ползунок двигается свободно, фильтр применяется, когда палец/мышь отпущены (или стрелками — по отпусканию клавиши):
 * каждое применение — шаг в истории браузера.
 */
export function PriceRange({ value, prices, fx, currency, onCurrencyChange, onChange }: PriceRangeProps) {
  const { t } = useTranslation();
  const { locale, dates } = useLang();
  const scale = priceScale(prices, value, currency, fx);
  const committed = toThumbs(value, scale, fx);
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const draftRef = useRef<[number, number] | null>(null);
  const [a, b] = draft ?? committed;

  const setThumbs = (next: [number, number]) => {
    draftRef.current = next;
    setDraft(next);
  };
  const commit = () => {
    const d = draftRef.current;
    if (!d) return;
    draftRef.current = null;
    setDraft(null);
    if (d[0] === committed[0] && d[1] === committed[1]) return;
    onChange(fromThumbs(d, scale, fx));
  };
  const commitOnKey = (e: KeyboardEvent) => {
    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) commit();
  };

  const bins = histogram(prices, scale, fx);
  const peak = Math.max(1, ...bins);
  const span = scale.hi - scale.lo;
  const pct = (v: number) => ((v - scale.lo) / span) * 100;
  const money = (v: number) => formatAmount(v, scale.currency, locale);
  const binWidth = span / bins.length;

  const handlers = {
    onPointerUp: commit,
    onTouchEnd: commit,
    onKeyUp: commitOnKey,
    onBlur: commit,
  };

  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{t('filters.price')}</h3>
        {fx && (
          <div role="group" aria-label={t('filters.currency')} className="flex rounded-[10px] bg-surface-2 p-0.5">
            {(['USD', 'GEL'] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={currency === c}
                onClick={() => {
                  onCurrencyChange(c);
                }}
                className={`h-7 rounded-lg px-2.5 text-[13px] font-semibold whitespace-nowrap ${
                  currency === c ? 'bg-cur-on text-fg shadow-[0_1px_3px_rgb(0_0_0/0.12)]' : 'text-hint'
                }`}
              >
                {c === 'USD' ? '$ USD' : '₾ GEL'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex h-7 items-end gap-1.5 px-3" aria-hidden="true">
        {bins.map((n, i) => {
          const from = scale.lo + i * binWidth;
          const inside = from + binWidth > a && from < b;
          return (
            <span
              key={i}
              className={`flex-1 rounded-t ${inside ? 'bg-hbar' : 'bg-hbar/40'}`}
              style={{ height: n === 0 ? 0 : `${String(Math.max(12, (n / peak) * 100))}%` }}
            />
          );
        })}
      </div>

      <div className="dual-range relative h-7">
        <div className="absolute inset-x-3 top-3 h-1 rounded-sm bg-line" />
        <div
          className="absolute top-3 h-1 rounded-sm bg-brand"
          style={{
            left: `calc(12px + (100% - 24px) * ${String(pct(a) / 100)})`,
            right: `calc(12px + (100% - 24px) * ${String(1 - pct(b) / 100)})`,
          }}
        />
        <input
          type="range"
          min={scale.lo}
          max={scale.hi}
          step={scale.step}
          value={a}
          aria-label={t('filters.priceMin')}
          aria-valuetext={money(a)}
          style={{ zIndex: a > scale.lo + span / 2 ? 2 : 1 }}
          onChange={(e) => {
            setThumbs([Math.min(Number(e.target.value), b - scale.step), b]);
          }}
          {...handlers}
        />
        <input
          type="range"
          min={scale.lo}
          max={scale.hi}
          step={scale.step}
          value={b}
          aria-label={t('filters.priceMax')}
          aria-valuetext={money(b)}
          onChange={(e) => {
            setThumbs([a, Math.max(Number(e.target.value), a + scale.step)]);
          }}
          {...handlers}
        />
      </div>

      <div className="mt-1 flex justify-between px-0.5 text-sm font-semibold tabular-nums" aria-live="polite">
        <span>{money(a)}</span>
        <span>
          {money(b)}
          {b >= scale.hi && '+'}
        </span>
      </div>
      {fx && currency === 'GEL' && (
        <p data-testid="fx-note" className="mt-1.5 text-xs text-fg-3">
          {t('filters.fxNote', { rate: formatRate(fx.usd_gel, locale), date: dates.shortDate(fx.rate_date) })}
        </p>
      )}
    </div>
  );
}

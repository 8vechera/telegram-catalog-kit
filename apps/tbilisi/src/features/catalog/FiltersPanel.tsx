import { asFlag, asList, asRange, localeFormat, type Facets, type FilterValue } from '@catalog-kit/core';
import { RangeInput } from '@catalog-kit/core/react';
import { Check, PawPrint, Percent, Sparkles, type LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReferenceData } from '../../app/queries';
import type { CatalogSearch } from '../../app/search';
import { BEDS_BUCKETS, type BedsBucket } from '../../data/listing';
import { filterDef } from '../../filters.config';
import type { Currency } from '../../format';
import { useLang } from '../../i18n/use-lang';
import { PriceRange } from './PriceRange';

/** Разделы листа — быстрые чипы над списком открывают лист сразу на своём разделе. */
export type FilterSection = 'district' | 'price' | 'beds';

interface FiltersPanelProps {
  search: CatalogSearch;
  facets: Facets | undefined;
  prices: readonly number[];
  reference: ReferenceData;
  currency: Currency;
  onCurrencyChange: (c: Currency) => void;
  onChange: (id: string, value: FilterValue | undefined) => void;
  /** К какому разделу прокрутить при открытии; `focusTick` меняется на каждое открытие. */
  focus: FilterSection | null;
  focusTick: number;
}

const SECTION = 'border-b border-line py-3.5 first:pt-1.5 last:border-b-0';

/**
 * Содержимое листа фильтров (макет A3): районы чипами со счётчиками, цена ($ / ₾, гистограмма, ползунок), спальни
 * сегментами, площадь и этаж «от — до», переключатели. Значения, счётчики («честные» фасеты) и URL — ядро;
 * вёрстка — по макету.
 */
export function FiltersPanel({
  search,
  facets,
  prices,
  reference,
  currency,
  onCurrencyChange,
  onChange,
  focus,
  focusTick,
}: FiltersPanelProps) {
  const { t } = useTranslation();
  const { lang, locale } = useLang();
  const fmt = (n: number) => localeFormat(locale).number(n);
  const sections = useRef<Partial<Record<FilterSection, HTMLElement | null>>>({});

  // лист открывает <dialog> в эффекте родителя (он идёт после нашего) — прокручиваем на следующем кадре
  useEffect(() => {
    if (!focus) return;
    const raf = requestAnimationFrame(() => {
      sections.current[focus]?.scrollIntoView({ block: 'start' });
    });
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [focus, focusTick]);

  /* районы: по sort_order справочника; без квартир (с учётом остальных фильтров) — скрыты, кроме выбранных */
  const selectedDistricts = asList(search.district);
  const districtCounts = new Map((facets?.multi['district'] ?? []).map((f) => [f.value, f.count]));
  const districts = reference.districts.filter(
    (d) => (districtCounts.get(d.slug) ?? 0) > 0 || selectedDistricts.includes(d.slug),
  );
  const toggleDistrict = (slug: string) => {
    const next = selectedDistricts.includes(slug)
      ? selectedDistricts.filter((s) => s !== slug)
      : [...selectedDistricts, slug];
    onChange('district', next.length > 0 ? next : undefined);
  };

  /* спальни: студия — только если такие есть или выбрана */
  const selectedBeds = asList(search.beds);
  const bedCounts = new Map((facets?.multi['beds'] ?? []).map((f) => [f.value, f.count]));
  const beds = BEDS_BUCKETS.filter((b) => b !== 'studio' || (bedCounts.get(b) ?? 0) > 0 || selectedBeds.includes(b));
  const toggleBeds = (b: BedsBucket) => {
    const next = selectedBeds.includes(b) ? selectedBeds.filter((x) => x !== b) : [...selectedBeds, b];
    onChange('beds', next.length > 0 ? BEDS_BUCKETS.filter((x) => next.includes(x)) : undefined);
  };

  const toggles: { id: 'reno' | 'pets' | 'nofee'; icon: LucideIcon }[] = [
    { id: 'reno', icon: Sparkles },
    { id: 'pets', icon: PawPrint },
    { id: 'nofee', icon: Percent },
  ];

  return (
    <div className="pb-2">
      <section
        ref={(el) => {
          sections.current.district = el;
        }}
        className={`${SECTION} scroll-mt-2`}
        aria-labelledby="f-district"
      >
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <h3 id="f-district" className="text-base font-semibold">
            {t('filters.district')}
          </h3>
          <span className="text-[13px] text-fg-3">{t('filters.severalHint')}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {districts.map((d) => {
            const on = selectedDistricts.includes(d.slug);
            const count = districtCounts.get(d.slug) ?? 0;
            return (
              <button
                key={d.slug}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  toggleDistrict(d.slug);
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-chip border px-3 text-sm font-medium whitespace-nowrap ${
                  on ? 'border-brand bg-brand pl-2.5 text-on-brand' : 'border-chip-line bg-chip text-fg hover:border-line-2'
                }`}
              >
                {on && <Check size={16} strokeWidth={2.6} aria-hidden="true" />}
                {d.name[lang]}
                <span className={`text-[13px] tabular-nums ${on ? 'text-on-brand' : 'text-fg-3'}`}>{fmt(count)}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section
        ref={(el) => {
          sections.current.price = el;
        }}
        className={`${SECTION} scroll-mt-2`}
      >
        <PriceRange
          value={asRange(search.price)}
          prices={prices}
          fx={reference.fx}
          currency={currency}
          onCurrencyChange={onCurrencyChange}
          onChange={(v) => {
            onChange('price', v);
          }}
        />
      </section>

      <section
        ref={(el) => {
          sections.current.beds = el;
        }}
        className={`${SECTION} scroll-mt-2`}
        aria-labelledby="f-beds"
      >
        <h3 id="f-beds" className="mb-2.5 text-base font-semibold">
          {t('filters.beds')}
        </h3>
        <div className="flex gap-2">
          {beds.map((b) => {
            const on = selectedBeds.includes(b);
            const disabled = !on && (bedCounts.get(b) ?? 0) === 0;
            return (
              <button
                key={b}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={() => {
                  toggleBeds(b);
                }}
                className={`h-11 flex-1 rounded-btn border text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-45 ${
                  on ? 'border-brand bg-brand text-on-brand' : 'border-chip-line bg-chip text-fg'
                }`}
              >
                {b === 'studio' ? t('filters.studio') : b}
              </button>
            );
          })}
        </div>
      </section>

      {/* площадь и этаж — рядом; по-грузински буквы шире и «142-მდე» в четверть экрана не влезает → друг под другом */}
      <section className={`${SECTION} grid gap-4 ${lang === 'ka' ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {(['area', 'floor'] as const).map((id) => {
          const def = filterDef(id);
          return (
            <div key={id} className="min-w-0">
              <h3 className="mb-2.5 text-base font-semibold">{t(def.label)}</h3>
              <RangeInput
                def={def}
                value={asRange(search[id])}
                bounds={facets?.range[id]}
                onChange={(v) => {
                  onChange(id, v);
                }}
              />
            </div>
          );
        })}
      </section>

      <section className={SECTION}>
        {toggles.map(({ id, icon: Icon }) => {
          const checked = asFlag(search[id]);
          const count = facets?.bool[id];
          const disabled = !checked && count === 0;
          return (
            <label
              key={id}
              className={`relative flex h-[52px] items-center gap-3 border-b border-line text-[15px] font-medium last:border-b-0 ${
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
              }`}
            >
              <Icon size={20} className="shrink-0 text-hint" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{t(filterDef(id).label)}</span>
              {count !== undefined && <span className="mr-1 text-[13px] text-fg-3 tabular-nums">{fmt(count)}</span>}
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={checked}
                disabled={disabled}
                onChange={(e) => {
                  onChange(id, e.target.checked ? true : undefined);
                }}
              />
              <span
                aria-hidden="true"
                className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-sw-off transition-colors peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:absolute after:top-0.5 after:left-0.5 after:size-[27px] after:rounded-full after:bg-white after:shadow-[0_2px_4px_rgb(0_0_0/0.2)] after:transition-transform peer-checked:after:translate-x-5"
              />
            </label>
          );
        })}
      </section>
    </div>
  );
}

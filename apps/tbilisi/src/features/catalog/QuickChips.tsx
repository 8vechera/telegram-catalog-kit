import { asList, asRange } from '@catalog-kit/core';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ReferenceData } from '../../app/queries';
import type { CatalogSearch } from '../../app/search';
import { districtName } from '../../data/listing';
import { formatAmount, toGel, type Currency } from '../../format';
import { useLang } from '../../i18n/use-lang';
import type { FilterSection } from './FiltersPanel';

interface QuickChipsProps {
  search: CatalogSearch;
  reference: ReferenceData;
  currency: Currency;
  onOpen: (section: FilterSection) => void;
  /** Классы строки чипов (над картой — без верхнего отступа, на всю ширину рядом с кнопкой фильтров). */
  className?: string;
  /** Чипы над картой — с тенью (макет A2), иначе сливаются с подложкой. */
  floating?: boolean;
}

/**
 * Быстрые чипы «Район / Цена / Спальни» (макет A1): открывают лист фильтров на своём разделе. Выбрано — чип
 * показывает значение («Ваке +1», «до $900», «Спальни: 1, 2») и подсвечен акцентом.
 */
export function QuickChips({ search, reference, currency, onOpen, className = 'mt-3', floating = false }: QuickChipsProps) {
  const { t } = useTranslation();
  const { lang, locale } = useLang();

  const districts = asList(search.district);
  const districtLabel =
    districts.length === 0
      ? null
      : `${districtName(districts[0] ?? '', reference.index, lang)}${districts.length > 1 ? ` +${String(districts.length - 1)}` : ''}`;

  const price = asRange(search.price);
  const money = (usd: number) => {
    const gel = currency === 'GEL' ? toGel(usd, reference.fx) : null;
    return gel === null ? formatAmount(usd, 'USD', locale) : formatAmount(gel, 'GEL', locale);
  };
  let priceLabel: string | null = null;
  if (price?.min !== undefined && price.max !== undefined) priceLabel = `${money(price.min)}–${money(price.max)}`;
  else if (price?.min !== undefined) priceLabel = t('catalog.priceFrom', { value: money(price.min) });
  else if (price?.max !== undefined) priceLabel = t('catalog.priceUpTo', { value: money(price.max) });

  const beds = asList(search.beds);
  const bedsLabel =
    beds.length === 0
      ? null
      : `${t('catalog.chipBeds')}: ${beds.map((b) => (b === 'studio' ? t('filters.studio') : b)).join(', ')}`;

  const chips: { id: FilterSection; label: string; value: string | null }[] = [
    { id: 'district', label: t('catalog.chipDistrict'), value: districtLabel },
    { id: 'price', label: t('catalog.chipPrice'), value: priceLabel },
    { id: 'beds', label: t('catalog.chipBeds'), value: bedsLabel },
  ];

  return (
    <div className={`flex gap-2 ${className}`}>
      {chips.map(({ id, label, value }) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            onOpen(id);
          }}
          data-testid={`chip-${id}`}
          className={`flex h-10 min-w-0 flex-[1_0_auto] items-center justify-center gap-1.5 rounded-chip border px-3 text-sm lg:flex-none lg:px-4 font-medium whitespace-nowrap ${
            floating ? 'shadow-card dark:shadow-none' : ''
          } ${
            value === null
              ? 'border-chip-line bg-chip text-fg'
              : 'max-w-[60%] flex-[1_1_auto] border-brand bg-accent-soft text-brand-ink'
          }`}
        >
          <span className="truncate">{value ?? label}</span>
          <ChevronDown size={16} className="shrink-0 opacity-70" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

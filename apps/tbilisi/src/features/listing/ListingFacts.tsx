import { BedDouble, Building2, CircleParking, KeyRound, MapPin, PawPrint, Ruler, Sparkles, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Listing } from '../../data/listing';
import { formatArea } from '../../format';

interface Fact {
  id: string;
  icon: LucideIcon;
  label: string;
  value: string;
  /** «Уточнить» — в посте не сказано. */
  muted?: boolean;
}

/**
 * Плитки фактов (макет A4: 3 колонки по 56 px): спальни, площадь, этаж, ремонт, район, срок аренды; если известны —
 * ещё дом (новостройка / старый фонд), животные, парковка. Неизвестное ремонта — «Уточнить» приглушённо.
 */
export function ListingFacts({ listing, district }: { listing: Listing; district: string }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const facts: Fact[] = [
    {
      id: 'beds',
      icon: BedDouble,
      label: t('detail.factBedrooms'),
      value: listing.bedrooms === 0 ? t('card.studio') : String(listing.bedrooms),
    },
  ];
  if (listing.area_m2 !== null) {
    facts.push({
      id: 'area',
      icon: Ruler,
      label: t('detail.factArea'),
      value: `${formatArea(listing.area_m2, locale)} ${t('units.m2')}`,
    });
  }
  if (listing.floor !== null) {
    facts.push({
      id: 'floor',
      icon: Building2,
      label: t('detail.factFloor'),
      value:
        listing.floors_total === null
          ? String(listing.floor)
          : t('detail.floorOf', { floor: listing.floor, total: listing.floors_total }),
    });
  }
  facts.push({
    id: 'renovation',
    icon: Sparkles,
    label: t('detail.factRenovation'),
    value: listing.renovation ? t(`renovation.${listing.renovation}`) : t('detail.ask'),
    muted: listing.renovation === null,
  });
  facts.push({ id: 'district', icon: MapPin, label: t('detail.factDistrict'), value: district });
  facts.push(
    listing.min_term_months === null
      ? { id: 'term', icon: KeyRound, label: t('detail.factRental'), value: t('detail.longTerm') }
      : {
          id: 'term',
          icon: KeyRound,
          label: t('detail.factTerm'),
          value: t('detail.termFrom', { count: listing.min_term_months }),
        },
  );
  if (listing.new_building !== null) {
    facts.push({
      id: 'building',
      icon: Building2,
      label: t('detail.factBuilding'),
      value: listing.new_building ? t('detail.newBuilding') : t('detail.oldBuilding'),
    });
  }
  if (listing.pets_allowed !== null) {
    facts.push({
      id: 'pets',
      icon: PawPrint,
      label: t('detail.factPets'),
      value: listing.pets_allowed ? t('detail.allowed') : t('detail.notAllowed'),
    });
  }
  if (listing.parking !== null) {
    facts.push({
      id: 'parking',
      icon: CircleParking,
      label: t('detail.factParking'),
      value: listing.parking ? t('detail.yes') : t('detail.no'),
    });
  }

  // по-грузински слова длинные («საბურთალო», «ახალი აშენებული») и в три колонки не влезают — две колонки
  return (
    <dl className="mt-4 grid grid-cols-3 gap-2 [:lang(ka)_&]:grid-cols-2" data-testid="listing-facts">
      {facts.map(({ id, icon: Icon, label, value, muted }) => (
        <div
          key={id}
          className="flex min-h-14 min-w-0 flex-col justify-center gap-0.5 rounded-tile border border-line bg-surface px-[11px] py-1.5"
        >
          <dt className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-hint">
            <Icon size={16} strokeWidth={2} className="shrink-0 text-brand-ink" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </dt>
          <dd className={`line-clamp-2 text-[15px] leading-tight ${muted ? 'font-medium text-fg-3' : 'font-semibold'}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

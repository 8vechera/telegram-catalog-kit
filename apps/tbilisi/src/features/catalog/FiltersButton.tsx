import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface FiltersButtonProps {
  /** Включённых фильтров («Эта область» — один, см. area.ts). */
  count: number;
  onClick: () => void;
  /** list — 48 px рядом с поиском (макет A1); map — 40 px в строке чипов над картой (A2). */
  size?: 'list' | 'map';
}

/** Кнопка «Фильтры» со счётчиком включённых фильтров. */
export function FiltersButton({ count, onClick, size = 'list' }: FiltersButtonProps) {
  const { t } = useTranslation();
  const box = size === 'map' ? 'size-10 rounded-chip shadow-card dark:shadow-none' : 'size-12 rounded-in';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex shrink-0 items-center justify-center border border-input-line bg-surface text-fg ${box}`}
      aria-label={count > 0 ? t('catalog.filtersActive', { count }) : t('catalog.filters')}
      data-testid="filters-button"
    >
      <SlidersHorizontal size={20} aria-hidden="true" />
      {count > 0 && (
        <span className="absolute -top-1.5 -right-1.5 h-5 min-w-5 rounded-full bg-brand px-1.5 text-center text-xs leading-5 font-bold text-on-brand shadow-[0_0_0_2px_var(--c-page)]">
          {count}
        </span>
      )}
    </button>
  );
}

import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Чип «Эта область ×» — фильтр «Искать в этой области» задан (area.ts); нажатие снимает его. Над картой — с тенью,
 * в списке — под быстрыми чипами.
 */
export function AreaChip({ onClear, floating = false }: { onClear: () => void; floating?: boolean }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={t('map.clearArea')}
      className={`flex h-9 items-center gap-1.5 rounded-chip border border-brand bg-accent-soft pr-2.5 pl-3.5 text-sm font-medium whitespace-nowrap text-brand-ink ${
        floating ? 'pointer-events-auto shadow-float' : ''
      }`}
      data-testid="area-chip"
    >
      <span>{t('map.areaChip')}</span>
      <X size={16} aria-hidden="true" />
    </button>
  );
}

import { ArrowUpDown } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { listingSorts, type SortId } from '../../filters.config';

/**
 * Сортировка (макет: «⇅ Сначала новые» справа от счётчика): выглядит как текст, внутри — нативный <select>
 * (на телефоне — системный список, доступно с клавиатуры и скринридером).
 */
export function SortControl({ value, onChange }: { value: SortId; onChange: (id: SortId) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const current = listingSorts.find((s) => s.id === value) ?? listingSorts[0];
  return (
    <div className="relative flex h-10 min-w-0 items-center gap-1.5 text-sm font-medium text-hint focus-within:text-fg">
      <ArrowUpDown size={16} className="shrink-0" aria-hidden="true" />
      <span className="truncate" aria-hidden="true">
        {t(current.label)}
      </span>
      <label htmlFor={id} className="sr-only">
        {t('catalog.sortLabel')}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          const next = listingSorts.find((s) => s.id === e.target.value);
          if (next) onChange(next.id);
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
        data-testid="sort-select"
      >
        {listingSorts.map((s) => (
          <option key={s.id} value={s.id}>
            {t(s.label)}
          </option>
        ))}
      </select>
    </div>
  );
}

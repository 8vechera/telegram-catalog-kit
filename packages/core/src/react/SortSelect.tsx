import { useId } from 'react';
import { ChevronDownIcon } from './icons';

export interface SortOption {
  id: string;
  label: string;
}

export interface SortSelectProps {
  value: string;
  options: readonly SortOption[];
  onChange: (id: string) => void;
  label: string;
  className?: string;
}

/** Сортировка нативным <select> — на телефоне открывается системный выбор. */
export function SortSelect({ value, options, onChange, label, className }: SortSelectProps) {
  const id = useId();
  return (
    <div className={`relative ${className ?? ''}`}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className="h-11 w-full appearance-none truncate rounded-xl border border-line bg-field pr-9 pl-3 text-[15px] outline-none focus:border-focus"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-hint" />
    </div>
  );
}

import type { BoolFilterDef } from '../catalog/types';
import { useCoreT } from './i18n';
import { useNumberFormat } from './format';

export interface ToggleRowProps<T> {
  def: BoolFilterDef<T>;
  checked: boolean;
  /** Сколько записей останется, если включить (честный фасет). */
  count: number | undefined;
  onChange: (checked: boolean) => void;
}

/**
 * Переключатель «да/нет» со счётчиком. Включить «в пустоту» (0 записей) нельзя.
 * `relative` у label обязателен: скрытый чекбокс (sr-only = position:absolute) иначе позиционируется
 * от ближайшего fixed-предка (<dialog> листа), а не от прокручиваемого списка, и при фокусе
 * браузер прокручивает сам лист — шапка уезжает, внизу пустота (баг 01.12).
 */
export function ToggleRow<T>({ def, checked, count, onChange }: ToggleRowProps<T>) {
  const t = useCoreT();
  const fmt = useNumberFormat();
  const disabled = !checked && count === 0;
  return (
    <label
      className={`relative flex min-h-11 items-center gap-3 rounded-lg py-1.5 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
    >
      <span className="min-w-0 flex-1 text-[15px]">
        {t(def.label)}
        {count !== undefined && <span className="ml-1.5 text-sm text-hint tabular-nums">{fmt(count)}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
      />
      <span
        aria-hidden="true"
        className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full bg-field-strong transition-colors peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:absolute after:left-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}

import type { AnyFilterState, FilterDef, MultiFilterDef } from '../catalog/types';
import { asFlag, asList, asRange, asText } from '../catalog/engine';
import { useCoreT } from './i18n';
import { formatRangeNumber, useNumberFormat } from './format';
import { XIcon } from './icons';

export interface ActiveChipsProps<T> {
  defs: readonly FilterDef<T>[];
  state: AnyFilterState;
  /** Убрать фильтр целиком (value не задан) или одно значение multi-фильтра. */
  onRemove: (id: string, value?: string) => void;
  onReset: () => void;
  className?: string;
}

interface Chip {
  key: string;
  id: string;
  value?: string;
  text: string;
  title: string;
}

/** Чипы активных фильтров с крестиками + «Сбросить всё». */
export function ActiveChips<T>({ defs, state, onRemove, onReset, className }: ActiveChipsProps<T>) {
  const t = useCoreT();
  const fmt = useNumberFormat();

  const optionLabel = (def: MultiFilterDef<T>, v: string) =>
    def.optionLabels ? t(`${def.optionLabels}.${v}`, { defaultValue: v }) : v;

  const chips: Chip[] = [];
  for (const def of defs) {
    const raw = state[def.id];
    const label = t(def.label);
    switch (def.kind) {
      case 'text': {
        const q = asText(raw);
        if (q) chips.push({ key: def.id, id: def.id, text: t('core.quoted', { q }), title: `${label}: ${q}` });
        break;
      }
      case 'multi':
        for (const v of asList(raw)) {
          const text = optionLabel(def, v);
          chips.push({ key: `${def.id}:${v}`, id: def.id, value: v, text, title: `${label}: ${text}` });
        }
        break;
      case 'range': {
        const r = asRange(raw);
        if (!r) break;
        const unit = def.unit ? ` ${t(def.unit)}` : '';
        const n = (x: number) => formatRangeNumber(def, x, fmt);
        const span =
          r.min !== undefined && r.max !== undefined
            ? `${n(r.min)}–${n(r.max)}`
            : r.min !== undefined
              ? t('core.fromValue', { value: n(r.min) })
              : t('core.toValue', { value: n(r.max ?? 0) });
        chips.push({ key: def.id, id: def.id, text: `${label}: ${span}${unit}`, title: `${label}: ${span}${unit}` });
        break;
      }
      case 'bool':
        if (asFlag(raw)) chips.push({ key: def.id, id: def.id, text: label, title: label });
        break;
    }
  }

  if (chips.length === 0) return null;

  return (
    <ul className={`flex flex-wrap items-center gap-1.5 ${className ?? ''}`} aria-label={t('core.activeFilters')}>
      {chips.map((c) => (
        <li key={c.key}>
          <button
            type="button"
            title={c.title}
            aria-label={t('core.removeFilter', { label: c.title })}
            onClick={() => {
              onRemove(c.id, c.value);
            }}
            className="inline-flex h-8 max-w-[16rem] items-center gap-1 rounded-full bg-brand/15 pr-2 pl-3 text-sm text-fg ring-1 ring-brand/40 ring-inset hover:bg-brand/25"
          >
            <span className="truncate">{c.text}</span>
            <XIcon size={14} className="shrink-0 opacity-70" />
          </button>
        </li>
      ))}
      <li>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-8 items-center rounded-full px-2 text-sm font-medium text-link hover:underline"
        >
          {t('core.resetAll')}
        </button>
      </li>
    </ul>
  );
}

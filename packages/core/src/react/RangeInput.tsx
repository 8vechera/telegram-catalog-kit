import { useId, useState, type KeyboardEvent } from 'react';
import type { RangeBounds, RangeFilterDef, RangeValue } from '../catalog/types';
import { useCoreT } from './i18n';
import { convertAlt, formatRangeNumber, useNumberFormat } from './format';

export interface RangeInputProps<T> {
  def: RangeFilterDef<T>;
  value: RangeValue | null;
  /** Мин/макс среди подходящих записей — для подсказок в полях. */
  bounds: RangeBounds | undefined;
  onChange: (value: RangeValue | undefined) => void;
}

function toText(n: number | undefined): string {
  return n === undefined ? '' : String(n);
}

function parseNum(s: string): number | undefined {
  const digits = s.replace(/[^\d]/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * «от — до». Применяется по Enter и при уходе из поля (не на каждую цифру — каждое применение
 * пишет шаг в историю браузера). Внешние изменения (сброс, «назад») подтягиваются в поля.
 */
export function RangeInput<T>({ def, value, bounds, onChange }: RangeInputProps<T>) {
  const t = useCoreT();
  const fmt = useNumberFormat();
  const id = useId();

  const ext = `${toText(value?.min)}-${toText(value?.max)}`;
  const [prevExt, setPrevExt] = useState(ext);
  const [minText, setMinText] = useState(toText(value?.min));
  const [maxText, setMaxText] = useState(toText(value?.max));
  if (ext !== prevExt) {
    // значение поменялось снаружи — синхронизируем поля (паттерн «состояние из пропсов»)
    setPrevExt(ext);
    setMinText(toText(value?.min));
    setMaxText(toText(value?.max));
  }

  const commit = () => {
    let min = parseNum(minText);
    let max = parseNum(maxText);
    if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
    const next: RangeValue = {};
    if (min !== undefined) next.min = min;
    if (max !== undefined) next.max = max;
    const nextExt = `${toText(next.min)}-${toText(next.max)}`;
    if (nextExt === ext) {
      // ничего не поменялось — просто нормализуем текст
      setMinText(toText(next.min));
      setMaxText(toText(next.max));
      return;
    }
    onChange(next.min === undefined && next.max === undefined ? undefined : next);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
  };

  const unit = def.unit ? t(def.unit) : '';
  // с числом — шаблон словаря (`core.fromValue`: «от {{value}}», по-грузински «{{value}}-დან»), без числа — слово
  const ph = (n: number | null | undefined, key: 'core.from' | 'core.to') =>
    n === null || n === undefined
      ? t(key)
      : t(key === 'core.from' ? 'core.fromValue' : 'core.toValue', { value: formatRangeNumber(def, n, fmt) });

  const liveMin = parseNum(minText);
  const liveMax = parseNum(maxText);
  let altHint: string | null = null;
  if (def.alt && (liveMin !== undefined || liveMax !== undefined)) {
    const { factor, round, unit: altUnit } = def.alt;
    const a = liveMin !== undefined ? fmt(convertAlt(liveMin, factor, round)) : null;
    const b = liveMax !== undefined ? fmt(convertAlt(liveMax, factor, round)) : null;
    const span = a && b ? `${a} – ${b}` : a ? t('core.fromValue', { value: a }) : t('core.toValue', { value: b ?? '' });
    altHint = `≈ ${span} ${t(altUnit)}`;
  }

  const inputCls =
    'h-11 w-full min-w-0 rounded-lg border border-line bg-field px-3 text-base tabular-nums outline-none placeholder:text-hint focus:border-focus';

  return (
    <div>
      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor={`${id}-min`}>
          {`${t(def.label)}, ${t('core.from')}`}
        </label>
        <input
          id={`${id}-min`}
          className={inputCls}
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          placeholder={ph(bounds?.min, 'core.from')}
          value={minText}
          onChange={(e) => {
            setMinText(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={onKey}
        />
        <span className="text-hint" aria-hidden="true">
          –
        </span>
        <label className="sr-only" htmlFor={`${id}-max`}>
          {`${t(def.label)}, ${t('core.to')}`}
        </label>
        <input
          id={`${id}-max`}
          className={inputCls}
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          autoComplete="off"
          placeholder={ph(bounds?.max, 'core.to')}
          value={maxText}
          onChange={(e) => {
            setMaxText(e.target.value);
          }}
          onBlur={commit}
          onKeyDown={onKey}
        />
        {unit && <span className="w-6 shrink-0 text-sm text-hint">{unit}</span>}
      </div>
      {altHint && (
        <p className="mt-1 text-xs text-hint" aria-live="polite">
          {altHint}
        </p>
      )}
    </div>
  );
}

import { useId, useState } from 'react';
import { OTHER_GROUP, type FacetValue, type MultiFilterDef } from '../catalog/types';
import { groupMap, groupOf, normalizeText } from '../catalog/engine';
import { useCoreT } from './i18n';
import { useNumberFormat } from './format';
import { ChevronDownIcon, SearchIcon } from './icons';

export interface CheckListProps<T> {
  def: MultiFilterDef<T>;
  selected: readonly string[];
  /** Фасеты по этому фильтру (честные). undefined — ещё грузятся. */
  options: readonly FacetValue[] | undefined;
  onChange: (values: string[]) => void;
  /** Сколько вариантов видно до «Показать все». */
  collapsedCount?: number;
  /** Честные счётчики групп (если у фильтра есть groups): id группы → машин. */
  groupCounts?: Readonly<Record<string, number>>;
}

/** Множественный выбор с количеством «TOYOTA (12)». Выбранные всегда видны, даже с нулём. */
export function CheckList<T>(props: CheckListProps<T>) {
  return props.def.groups ? <GroupedCheckList {...props} /> : <FlatCheckList {...props} />;
}

function FlatCheckList<T>({ def, selected, options, onChange, collapsedCount = 6 }: CheckListProps<T>) {
  const t = useCoreT();
  const fmt = useNumberFormat();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const searchId = useId();

  if (!options) {
    return (
      <div className="space-y-2 py-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-6 animate-pulse rounded-md bg-skeleton" />
        ))}
      </div>
    );
  }

  const selectedSet = new Set(selected);
  const present = new Set(options.map((o) => o.value));
  const label = (value: string): string =>
    def.optionLabels ? t(`${def.optionLabels}.${value}`, { defaultValue: value }) : value;
  const merged: FacetValue[] = [
    ...options,
    ...selected.filter((v) => !present.has(v)).map((value) => ({ value, count: 0 })),
  ];
  // «по алфавиту» с подписями из словаря — по подписи (штаты: значение TX, подпись «Texas»), а не по значению
  if (def.optionsSort === 'alpha' && def.optionLabels) {
    merged.sort((a, b) => label(a.value).localeCompare(label(b.value), undefined, { numeric: true, sensitivity: 'base' }));
  }

  if (merged.length === 0) {
    return <p className="py-1 text-sm text-hint">{t('core.noOptions')}</p>;
  }

  let visible: FacetValue[];
  if (expanded) {
    const q = normalizeText(query);
    visible = q ? merged.filter((o) => normalizeText(label(o.value)).includes(q)) : merged;
  } else {
    const head = merged.slice(0, collapsedCount);
    const headSet = new Set(head.map((o) => o.value));
    visible = [...head, ...merged.filter((o) => selectedSet.has(o.value) && !headSet.has(o.value))];
  }

  const toggle = (value: string, on: boolean) => {
    onChange(on ? [...selected, value] : selected.filter((v) => v !== value));
  };

  return (
    <div>
      {expanded && merged.length > 10 && (
        <div className="relative mb-2">
          <SearchIcon size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-hint" />
          <label htmlFor={searchId} className="sr-only">
            {t('core.searchInList')}
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder={t('core.searchInList')}
            className="h-10 w-full rounded-lg border border-line bg-field pr-3 pl-9 text-base outline-none focus:border-focus"
            autoComplete="off"
          />
        </div>
      )}
      <ul className="-mx-1">
        {visible.map((o) => {
          const checked = selectedSet.has(o.value);
          return (
            <li key={o.value}>
              <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-field">
                <input
                  type="checkbox"
                  className="size-[18px] shrink-0 accent-brand"
                  checked={checked}
                  onChange={(e) => {
                    toggle(o.value, e.target.checked);
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-[15px]">{label(o.value)}</span>
                <span className="shrink-0 text-sm text-hint tabular-nums">{fmt(o.count)}</span>
              </label>
            </li>
          );
        })}
        {expanded && visible.length === 0 && <li className="px-1 py-2 text-sm text-hint">{t('core.noOptions')}</li>}
      </ul>
      {merged.length > collapsedCount && (
        <button
          type="button"
          className="mt-1 rounded-md py-1 text-sm font-medium text-link"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded((x) => !x);
            setQuery('');
          }}
        >
          {expanded ? t('core.showLess') : t('core.showAll', { count: merged.length })}
        </button>
      )}
    </div>
  );
}

/**
 * Варианты под общими ярлыками («Повреждения кузова», «Техника», …): строка группы — галочка «вся
 * группа» (частичный выбор — промежуточное состояние), подпись, честный счётчик и стрелка, которая
 * раскрывает варианты. Группа с выбранными вариантами раскрыта сразу. Пустые группы не показываем.
 */
function GroupedCheckList<T>({ def, selected, options, onChange, groupCounts }: CheckListProps<T>) {
  const t = useCoreT();
  const fmt = useNumberFormat();
  const baseId = useId();
  const map = groupMap(def) ?? new Map<string, string>();
  const selectedSet = new Set(selected);
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(selected.map((v) => groupOf(map, v))),
  );

  if (!options) {
    return (
      <div className="space-y-2 py-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-6 animate-pulse rounded-md bg-skeleton" />
        ))}
      </div>
    );
  }

  const present = new Set(options.map((o) => o.value));
  const merged: FacetValue[] = [
    ...options,
    ...selected.filter((v) => !present.has(v)).map((value) => ({ value, count: 0 })),
  ];
  const groups = [
    ...(def.groups ?? []),
    { id: OTHER_GROUP, label: def.otherGroupLabel ?? 'core.otherGroup', values: [] as readonly string[] },
  ];
  const byGroup = new Map<string, FacetValue[]>();
  for (const o of merged) {
    const g = groupOf(map, o.value);
    byGroup.set(g, [...(byGroup.get(g) ?? []), o]);
  }
  const shown = groups.filter((g) => (byGroup.get(g.id)?.length ?? 0) > 0);
  if (shown.length === 0) return <p className="py-1 text-sm text-hint">{t('core.noOptions')}</p>;

  const label = (value: string): string =>
    def.optionLabels ? t(`${def.optionLabels}.${value}`, { defaultValue: value }) : value;

  const setGroup = (values: readonly string[], on: boolean) => {
    const rest = selected.filter((v) => !values.includes(v));
    onChange(on ? [...rest, ...values] : rest);
  };
  const toggleOpen = (id: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <ul className="-mx-1">
      {shown.map((g) => {
        const items = byGroup.get(g.id) ?? [];
        const values = items.map((o) => o.value);
        const picked = values.filter((v) => selectedSet.has(v)).length;
        const all = picked === values.length;
        const isOpen = open.has(g.id);
        const listId = `${baseId}-${g.id}`;
        const groupLabel = t(g.label);
        const count = groupCounts?.[g.id];
        return (
          <li key={g.id}>
            <div className="flex items-center">
              <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-field">
                <input
                  type="checkbox"
                  className="size-[18px] shrink-0 accent-brand"
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = picked > 0 && !all;
                  }}
                  aria-checked={picked > 0 && !all ? 'mixed' : all}
                  onChange={() => {
                    setGroup(values, !all);
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{groupLabel}</span>
                {count !== undefined && <span className="shrink-0 text-sm text-hint tabular-nums">{fmt(count)}</span>}
              </label>
              <button
                type="button"
                className="ml-1 inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-hint hover:bg-field"
                aria-expanded={isOpen}
                aria-controls={listId}
                aria-label={t('core.groupOptions', { label: groupLabel, count: values.length })}
                onClick={() => {
                  toggleOpen(g.id);
                }}
              >
                <ChevronDownIcon size={18} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {isOpen && (
              <ul id={listId} className="mb-1 ml-[26px] border-l border-line pl-2">
                {items.map((o) => (
                  <li key={o.value}>
                    <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-field">
                      <input
                        type="checkbox"
                        className="size-[18px] shrink-0 accent-brand"
                        checked={selectedSet.has(o.value)}
                        onChange={(e) => {
                          onChange(
                            e.target.checked ? [...selected, o.value] : selected.filter((v) => v !== o.value),
                          );
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate text-[15px]">{label(o.value)}</span>
                      <span className="shrink-0 text-sm text-hint tabular-nums">{fmt(o.count)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

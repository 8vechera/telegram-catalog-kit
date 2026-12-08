import type { ReactNode } from 'react';
import type { AnyFilterState, BoolFilterDef, Facets, FilterDef, FilterValue } from '../catalog/types';
import { asFlag, asList, asRange } from '../catalog/engine';
import { CheckList } from './CheckList';
import { RangeInput } from './RangeInput';
import { ToggleRow } from './ToggleRow';
import { useCoreT } from './i18n';

export interface FilterPanelProps<T> {
  defs: readonly FilterDef<T>[];
  state: AnyFilterState;
  /** Честные фасеты; undefined — ещё считаются (показываем скелетоны списков). */
  facets: Facets | undefined;
  onChange: (id: string, value: FilterValue | undefined) => void;
  /** Фильтры, которые рисуются в другом месте (поиск в шапке). */
  exclude?: readonly string[];
  className?: string;
}

type Block<T> = { type: 'single'; def: FilterDef<T> } | { type: 'bools'; defs: BoolFilterDef<T>[] };

/** Подряд идущие переключатели — одним блоком без заголовка. */
function toBlocks<T>(defs: readonly FilterDef<T>[]): Block<T>[] {
  const blocks: Block<T>[] = [];
  for (const def of defs) {
    const last = blocks.at(-1);
    if (def.kind === 'bool') {
      if (last?.type === 'bools') last.defs.push(def);
      else blocks.push({ type: 'bools', defs: [def] });
    } else {
      blocks.push({ type: 'single', def });
    }
  }
  return blocks;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 border-b border-line py-4 last:border-b-0">
      <legend className="float-left mb-2 w-full text-[13px] font-semibold tracking-wide text-hint uppercase">
        {title}
      </legend>
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

/** Панель фильтров по декларативному конфигу: multi / range / bool (text — в шапке каталога). */
export function FilterPanel<T>({ defs, state, facets, onChange, exclude = [], className }: FilterPanelProps<T>) {
  const t = useCoreT();
  const shown = defs.filter((d) => d.kind !== 'text' && !exclude.includes(d.id));
  const byId = new Map(defs.map((d) => [d.id, d]));

  return (
    <div className={className}>
      {toBlocks(shown).map((block) => {
        if (block.type === 'bools') {
          // переключатель, который ничего не сужает (подходят все записи), не показываем —
          // например «На ходу», если в выгрузке все лоты на ходу
          const useful = block.defs.filter(
            (def) => asFlag(state[def.id]) || !facets || (facets.bool[def.id] ?? 0) < facets.total,
          );
          if (useful.length === 0) return null;
          return (
            <div key={block.defs.map((d) => d.id).join('+')} className="border-b border-line py-3 last:border-b-0">
              {useful.map((def) => (
                <ToggleRow
                  key={def.id}
                  def={def}
                  checked={asFlag(state[def.id])}
                  count={facets?.bool[def.id]}
                  onChange={(on) => {
                    onChange(def.id, on ? true : undefined);
                  }}
                />
              ))}
            </div>
          );
        }
        const { def } = block;
        switch (def.kind) {
          case 'multi': {
            const parent = def.dependsOn ? byId.get(def.dependsOn) : undefined;
            const parentEmpty = parent !== undefined && asList(state[parent.id]).length === 0;
            return (
              <Section key={def.id} title={t(def.label)}>
                {parentEmpty ? (
                  <p className="py-1 text-sm text-hint">{t('core.selectParentFirst', { parent: t(parent.label) })}</p>
                ) : (
                  <CheckList
                    def={def}
                    selected={asList(state[def.id])}
                    options={facets?.multi[def.id]}
                    groupCounts={facets?.groups[def.id]}
                    onChange={(values) => {
                      onChange(def.id, values.length > 0 ? values : undefined);
                    }}
                  />
                )}
              </Section>
            );
          }
          case 'range':
            return (
              <Section key={def.id} title={t(def.label)}>
                <RangeInput
                  def={def}
                  value={asRange(state[def.id])}
                  bounds={facets?.range[def.id]}
                  onChange={(v) => {
                    onChange(def.id, v);
                  }}
                />
              </Section>
            );
          case 'bool':
          case 'text':
            return null;
        }
      })}
    </div>
  );
}

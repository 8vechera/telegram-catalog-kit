/** Изменения состояния фильтров (чистые функции — их вызывает UI перед navigate). */
import { asList } from './engine';
import type { AnyFilterState, FilterDef, FilterValue } from './types';

/**
 * Поставить/убрать значение фильтра. Если у фильтра есть зависимые (`dependsOn`) и он опустел —
 * зависимые тоже сбрасываем (сняли все марки → модели теряют смысл). Ключи вне конфига
 * (sort, page…) не трогаем — page сбрасывает вызывающий.
 */
export function withFilter<T, S extends AnyFilterState>(
  defs: readonly FilterDef<T>[],
  state: S,
  id: string,
  value: FilterValue | undefined,
): S {
  const next: Record<string, unknown> = { ...state, [id]: value };
  const emptied = value === undefined || (Array.isArray(value) && value.length === 0);
  if (emptied) {
    next[id] = undefined;
    for (const dep of dependentsOf(defs, id)) next[dep] = undefined;
  }
  return next as S;
}

/** Все фильтры, зависящие от id (транзитивно). */
export function dependentsOf<T>(defs: readonly FilterDef<T>[], id: string): string[] {
  const out: string[] = [];
  const queue = [id];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const d of defs) {
      if (d.kind === 'multi' && d.dependsOn === cur && !out.includes(d.id)) {
        out.push(d.id);
        queue.push(d.id);
      }
    }
  }
  return out;
}

/** Убрать одно значение из multi-фильтра (крестик на чипе). */
export function withoutValue<T, S extends AnyFilterState>(
  defs: readonly FilterDef<T>[],
  state: S,
  id: string,
  value: string,
): S {
  const rest = asList(state[id]).filter((v) => v !== value);
  return withFilter(defs, state, id, rest.length > 0 ? rest : undefined);
}

/** Сбросить все фильтры конфига, сохранив прочие ключи (sort). */
export function withoutFilters<T, S extends AnyFilterState>(defs: readonly FilterDef<T>[], state: S): S {
  const next: Record<string, unknown> = { ...state };
  for (const d of defs) next[d.id] = undefined;
  return next as S;
}

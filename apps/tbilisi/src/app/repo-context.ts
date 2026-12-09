import { createContext, useContext } from 'react';
import type { ListingsRepository } from '../data/repo';

export const RepoContext = createContext<ListingsRepository | null>(null);

/** Репозиторий квартир из контекста (создаётся один раз в main.tsx). */
export function useRepo(): ListingsRepository {
  const repo = useContext(RepoContext);
  if (!repo) throw new Error('RepoContext не задан: оберните приложение в <RepoContext value={repo}>');
  return repo;
}

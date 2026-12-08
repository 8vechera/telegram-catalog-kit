import { createContext, useContext } from 'react';
import type { CarsRepository } from '../data/repo';

export const RepoContext = createContext<CarsRepository | null>(null);

/** Репозиторий машин из контекста (создаётся один раз в main.tsx). */
export function useRepo(): CarsRepository {
  const repo = useContext(RepoContext);
  if (!repo) throw new Error('RepoContext не задан: оберните приложение в <RepoContext value={repo}>');
  return repo;
}

import type { ReactNode } from 'react';
import { useCoreT } from './i18n';
import { RefreshIcon } from './icons';

export interface ProductGridProps<T> {
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  /** pending — первая загрузка (скелетоны), error — ошибка без данных, success — данные есть. */
  status: 'pending' | 'error' | 'success';
  /** Догружается следующая страница — скелетоны в конце сетки. */
  loadingMore?: boolean;
  /** Карточка-скелетон того же размера, что настоящая (без прыжков вёрстки). */
  skeleton: ReactNode;
  skeletonCount?: number;
  onRetry?: () => void;
  /** Что показать, если ничего не нашлось (например, EmptyState со сбросом фильтров). */
  empty?: ReactNode;
  /** Колонки сетки. По умолчанию: 2 на телефоне, 3 / 4 по ширине контейнера. */
  className?: string;
}

const DEFAULT_GRID = 'grid grid-cols-2 gap-2.5 @3xl:grid-cols-3 @3xl:gap-4 @6xl:grid-cols-4';

/** Сетка товаров со всеми состояниями: загрузка, ошибка, пусто, догрузка. */
export function ProductGrid<T>({
  items,
  getKey,
  renderItem,
  status,
  loadingMore = false,
  skeleton,
  skeletonCount = 8,
  onRetry,
  empty,
  className = DEFAULT_GRID,
}: ProductGridProps<T>) {
  if (status === 'error' && items.length === 0) {
    return <ErrorState onRetry={onRetry} />;
  }
  if (status === 'pending' && items.length === 0) {
    return (
      <div className="@container">
        <ul className={className} aria-busy="true">
          {Array.from({ length: skeletonCount }, (_, i) => (
            <li key={i}>{skeleton}</li>
          ))}
        </ul>
      </div>
    );
  }
  if (items.length === 0) {
    return <>{empty ?? <EmptyState />}</>;
  }
  return (
    <div className="@container">
      <ul className={className} aria-busy={loadingMore}>
        {items.map((item, i) => (
          <li key={getKey(item)} className="min-w-0">
            {renderItem(item, i)}
          </li>
        ))}
        {loadingMore &&
          Array.from({ length: Math.min(4, skeletonCount) }, (_, i) => <li key={`sk-${String(i)}`}>{skeleton}</li>)}
      </ul>
    </div>
  );
}

export function EmptyState({ action, title, text }: { action?: ReactNode; title?: string; text?: string }) {
  const t = useCoreT();
  return (
    <div className="flex flex-col items-center rounded-[var(--radius-card)] bg-surface px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title ?? t('core.emptyTitle')}</p>
      <p className="mt-1 max-w-sm text-sm text-hint">{text ?? t('core.emptyText')}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry?: (() => void) | undefined }) {
  const t = useCoreT();
  return (
    <div role="alert" className="flex flex-col items-center rounded-[var(--radius-card)] bg-surface px-6 py-12 text-center">
      <p className="text-lg font-semibold">{t('core.errorTitle')}</p>
      <p className="mt-1 max-w-sm text-sm text-hint">{t('core.errorText')}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 font-semibold text-on-brand"
        >
          <RefreshIcon size={18} />
          {t('core.retry')}
        </button>
      )}
    </div>
  );
}

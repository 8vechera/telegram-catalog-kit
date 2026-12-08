/** Скелетон той же раскладки, что страница (без прыжков вёрстки). */
export function CarPageSkeleton({ label }: { label: string }) {
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-8" aria-busy="true">
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className="aspect-[4/3] animate-pulse bg-skeleton lg:rounded-[var(--radius-card)]" aria-hidden="true" />
      <div className="space-y-3 px-3 pt-4 lg:px-0 lg:pt-0" aria-hidden="true">
        <div className="h-7 w-3/4 animate-pulse rounded bg-skeleton" />
        <div className="h-9 w-32 animate-pulse rounded bg-skeleton" />
        <div className="h-11 w-full animate-pulse rounded-xl bg-skeleton" />
        <div className="h-48 animate-pulse rounded-[var(--radius-card)] bg-skeleton" />
      </div>
    </div>
  );
}

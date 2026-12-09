/** Скелетон той же раскладки, что страница квартиры (без прыжков вёрстки). */
export function ListingPageSkeleton({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-6xl lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-8 lg:px-6 lg:pt-20" aria-busy="true">
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className="aspect-[43/30] animate-pulse bg-skeleton lg:aspect-[4/3] lg:rounded-card" aria-hidden="true" />
      <div className="relative -mt-6 space-y-3 rounded-t-3xl bg-page px-4 pt-5 lg:mt-0 lg:px-0 lg:pt-0" aria-hidden="true">
        <div className="h-9 w-40 animate-pulse rounded bg-skeleton" />
        <div className="h-5 w-28 animate-pulse rounded bg-skeleton" />
        <div className="h-11 w-full animate-pulse rounded-xl bg-skeleton" />
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-tile bg-skeleton" />
          ))}
        </div>
        <div className="h-24 animate-pulse rounded bg-skeleton" />
      </div>
    </div>
  );
}

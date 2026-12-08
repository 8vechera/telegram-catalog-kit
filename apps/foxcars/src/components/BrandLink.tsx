import { Link, useLocation } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FoxLogo } from '../logo/FoxLogo';

/** Колесо в логотипе делает оборот (по нажатию). Без анимаций (prefers-reduced-motion) — стоит. */
function spinWheel(root: HTMLElement | null): void {
  const wheel = root?.querySelector('.fcl-spin');
  if (!wheel || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  wheel.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
    duration: 900,
    easing: 'cubic-bezier(.3,.75,.25,1)',
  });
}

/**
 * Логотип FoxCars — ссылка на главную (каталог без фильтров, наверх страницы). Уже на чистой главной —
 * плавно наверх, без новой записи в истории. Колесо при нажатии делает оборот.
 */
export function BrandLink({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLAnchorElement>(null);
  const atHome = useLocation({ select: (l) => l.pathname === '/' && l.searchStr === '' });
  return (
    <Link
      ref={ref}
      to="/"
      search={{}}
      aria-label={t('app.toHome')}
      onClick={(e) => {
        spinWheel(ref.current);
        if (!atHome) return;
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      className={`inline-flex shrink-0 items-center rounded-lg px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg ${className}`}
    >
      {/* сюда перелетает логотип заставки (src/splash/splash.ts); размер — `app-header-logo` (ядро, theme.css) */}
      <FoxLogo data-brand-logo="" className="app-header-logo" />
    </Link>
  );
}

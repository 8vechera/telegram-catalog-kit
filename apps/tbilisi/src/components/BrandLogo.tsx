import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BRAND_AVATAR, BRAND_NAME } from '../brand';
import { MonogramLogo } from './icons';

/** Логотип в шапке (по макету `.brand`): круглый аватар 26 px + название, 700 15px. Ссылка на каталог. */
export function BrandLogo() {
  const { t } = useTranslation();
  return (
    <Link
      to="/"
      aria-label={`${BRAND_NAME} — ${t('app.toHome')}`}
      className="app-header-logo flex min-w-0 items-center gap-2 rounded-full text-[15px] leading-5 font-bold tracking-[-0.01em] whitespace-nowrap text-fg"
    >
      {BRAND_AVATAR ? (
        <img src={BRAND_AVATAR} alt="" width={26} height={26} className="size-[26px] shrink-0 rounded-full object-cover" />
      ) : (
        <MonogramLogo />
      )}
      <span className="truncate">{BRAND_NAME}</span>
    </Link>
  );
}

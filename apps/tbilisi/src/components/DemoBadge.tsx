import { FlaskConical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRepoInfo } from '../app/queries';

/** «демо» — когда каталог показывает выдуманные квартиры (фикстуры). */
export function DemoBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const info = useRepoInfo();
  if (!info.data?.demo) return null;
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 text-[11px] font-semibold text-brand-ink ${className}`}
      title={t('app.demoBadgeHint')}
      data-testid="demo-badge"
    >
      <FlaskConical size={12} aria-hidden="true" />
      {t('app.demoBadge')}
    </span>
  );
}

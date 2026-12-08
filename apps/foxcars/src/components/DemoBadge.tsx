import { FlaskConical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRepoInfo } from '../app/queries';

/** «демо-данные» — когда каталог показывает выдуманные машины (фикстуры). */
export function DemoBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const info = useRepoInfo();
  if (!info.data?.demo) return null;
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-warn-bg px-2 text-[11px] font-semibold text-warn-text ${className}`}
      title={t('app.demoBadgeHint')}
    >
      <FlaskConical size={12} aria-hidden="true" />
      {t('app.demoBadge')}
    </span>
  );
}

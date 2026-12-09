import { useAppLanguage } from '@catalog-kit/core/react';
import { useTranslation } from 'react-i18next';
import { appI18n } from '../i18n';
import type { AppLang } from '../i18n/resources';

/** Подписи переключателя (макет: «EN · RU · ქა») и названия языков для скринридера — на своём языке. */
const LABELS: Readonly<Record<AppLang, { short: string; name: string; lang: string }>> = {
  en: { short: 'EN', name: 'English', lang: 'en' },
  ru: { short: 'RU', name: 'Русский', lang: 'ru' },
  ka: { short: 'ქა', name: 'ქართული', lang: 'ka' },
};

/**
 * Переключатель языка (макет `.lang`): пилюля с тремя кодами, текущий — акцентом. Выбор запоминается (createAppI18n).
 * `data-lang-switch`: e2e исключает его из проверки «на странице нет чужой письменности» — здесь все три языка нарочно.
 */
export function LanguageSwitch({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const { language, languages, setLanguage } = useAppLanguage(appI18n);
  return (
    <div
      role="group"
      aria-label={t('app.language')}
      data-lang-switch=""
      className={`flex h-9 shrink-0 items-center rounded-full border border-line bg-surface px-[3px] dark:rounded-[10px] ${className}`}
    >
      {languages.map((lng, i) => {
        const label = LABELS[lng];
        const on = lng === language;
        return (
          <span key={lng} className="flex items-center">
            {i > 0 && (
              <span aria-hidden="true" className="px-px text-[13px] font-semibold text-fg-3">
                ·
              </span>
            )}
            <button
              type="button"
              lang={label.lang}
              aria-label={label.name}
              aria-pressed={on}
              onClick={() => {
                if (!on) setLanguage(lng);
              }}
              className={`flex h-7 min-w-[34px] items-center justify-center rounded-[14px] px-2 text-[13px] leading-4 font-semibold dark:rounded-[7px] ${
                on ? 'bg-brand text-on-brand' : 'text-hint hover:text-fg'
              }`}
            >
              {label.short}
            </button>
          </span>
        );
      })}
    </div>
  );
}

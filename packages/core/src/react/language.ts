import { useTranslation } from 'react-i18next';
import type { AppI18n } from '../i18n/app-i18n';
import { intlLocale, matchLanguage } from '../i18n/lang';

export interface AppLanguage<L extends string> {
  /** Текущий язык. */
  language: L;
  /** Поддерживаемые языки — в порядке словарей (для переключателя). */
  languages: readonly L[];
  /** Выбор пользователя: переключить и запомнить. */
  setLanguage: (lang: L) => void;
  /** Локаль Intl текущего языка (en-US / ru-RU / ka-GE) — для localeFormat. */
  locale: string;
}

/**
 * Язык интерфейса для переключателя и форматтеров. Компонент перерисовывается при смене языка
 * (react-i18next подписан на languageChanged).
 */
export function useAppLanguage<L extends string>(app: AppI18n<L>): AppLanguage<L> {
  const { i18n } = useTranslation();
  const language = matchLanguage(i18n.language, app.languages) ?? app.language();
  return {
    language,
    languages: app.languages,
    setLanguage: (lang) => {
      void app.setLanguage(lang);
    },
    locale: intlLocale(language),
  };
}

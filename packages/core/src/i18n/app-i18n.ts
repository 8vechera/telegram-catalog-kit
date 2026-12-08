/**
 * i18next для приложения каталога: словари всех языков в бандле (инициализация синхронная).
 *   - initI18n      — язык задан приложением (FoxCars: английский, решение 02.12). Ничего лишнего в бандле.
 *   - createAppI18n — язык выбирается на лету (Тбилиси: EN / RU / KA): при запуске сохранённый выбор пользователя →
 *                     язык Telegram → по умолчанию; выбор пользователя запоминается в localStorage.
 * В обоих `<html lang>` следует за текущим языком.
 */
import i18next, { type i18n as I18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getTelegramLanguageCode } from '../tg';
import { intlLocale, matchLanguage, pickLanguage } from './lang';

export interface InitI18nOptions<L extends string> {
  /** Словари (namespace `translation`) по языкам. Ключи — поддерживаемые языки (их порядок — для переключателя). */
  resources: Readonly<Record<L, object>>;
  /** fallbackLng i18next: нет строки в словаре текущего языка — берётся отсюда. */
  fallback: L;
  /** Язык при запуске. */
  language: L;
  /** Держать `<html lang>` равным текущему языку. По умолчанию — да. */
  htmlLang?: boolean;
}

function setHtmlLang(lang: string): void {
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

/**
 * Инициализировать i18next (синхронно: словари уже в бандле) на заданном языке. Вызывать один раз, до первого
 * рендера (модуль `src/i18n/index.ts` приложения). Экземпляр — тот же, что у react-i18next (useTranslation).
 */
export function initI18n<L extends string>(options: InitI18nOptions<L>, instance: I18n = i18next): I18n {
  const languages = Object.keys(options.resources) as L[];
  if (options.htmlLang ?? true) instance.on('languageChanged', setHtmlLang);
  void instance.use(initReactI18next).init({
    lng: options.language,
    fallbackLng: options.fallback,
    resources: Object.fromEntries(languages.map((l) => [l, { translation: options.resources[l] }])),
    // ключи бывают значениями из базы («values.damage.передняя часть»): двоеточие в них — не пространство имён
    nsSeparator: false,
    interpolation: { escapeValue: false }, // React сам экранирует
    returnNull: false,
  });
  return instance;
}

export interface AppI18nOptions<L extends string> extends Omit<InitI18nOptions<L>, 'language'> {
  /** `fallback` здесь ещё и язык при запуске, если ни выбор пользователя, ни Telegram не подошли. */
  fallback: L;
  /** Ключ localStorage для выбора пользователя; не задан — выбор не запоминается. */
  storageKey?: string;
  /** Брать язык из Telegram (`language_code`), если пользователь ещё не выбирал. По умолчанию — да. */
  telegram?: boolean;
}

export interface AppI18n<L extends string> {
  /** Экземпляр i18next (тот же, что у react-i18next: useTranslation). */
  readonly i18n: I18n;
  /** Поддерживаемые языки — в порядке `resources`. */
  readonly languages: readonly L[];
  /** Текущий язык (из поддерживаемых). */
  language(): L;
  /** Выбор пользователя: переключить язык и запомнить (если задан storageKey). */
  setLanguage(lang: L): Promise<void>;
  /** Локаль Intl текущего языка: en → en-US, ru → ru-RU, ka → ka-GE (для localeFormat). */
  intlLocale(): string;
}

function readStored(key: string): string | null {
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return null; // нет localStorage (node, запрет в браузере)
  }
}

function writeStored(key: string, value: string): void {
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    /* не запомнили — не страшно, язык всё равно переключится */
  }
}

/**
 * i18next с выбором языка на лету. Язык при запуске: сохранённый выбор → язык Telegram (работает и до загрузки SDK —
 * см. getTelegramLanguageCode) → `fallback`. Вызывать один раз, до первого рендера.
 */
export function createAppI18n<L extends string>(options: AppI18nOptions<L>, instance: I18n = i18next): AppI18n<L> {
  const { fallback, storageKey, telegram = true } = options;
  const languages = Object.keys(options.resources) as L[];
  const language = pickLanguage({
    supported: languages,
    fallback,
    stored: storageKey ? readStored(storageKey) : null,
    telegram: telegram ? getTelegramLanguageCode() : null,
  });
  initI18n({ resources: options.resources, fallback, language, htmlLang: options.htmlLang }, instance);

  const current = (): L => matchLanguage(instance.language, languages) ?? fallback;
  return {
    i18n: instance,
    languages,
    language: current,
    async setLanguage(lang) {
      if (storageKey) writeStored(storageKey, lang);
      await instance.changeLanguage(lang);
    },
    intlLocale: () => intlLocale(current()),
  };
}

/**
 * Словари всех языков в виде ресурсов i18next. Порядок ключей = порядок переключателя языка: EN · RU · ქა.
 * Без побочных эффектов (читают i18n/index.ts, vite.config.ts — тексты index.html — и тесты).
 */
import { en } from './en.ts';
import { ka } from './ka.ts';
import { ru } from './ru.ts';

export const translations = { en, ru, ka } as const;

export type AppLang = keyof typeof translations;

/** Язык по умолчанию: сайт вне Telegram без сохранённого выбора, index.html при сборке. */
export const DEFAULT_LANG: AppLang = 'en';

/** Ключ localStorage для выбора пользователя. */
export const LANG_STORAGE_KEY = 'tbilisi.lang';
